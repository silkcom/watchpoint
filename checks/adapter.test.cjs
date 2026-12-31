const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

test('fresh stop replies alone advance the matching role pair', async (t) => {
  const options = await fixture(t)
  await review(options, async ({ author, reader }, stop) => {
    assert.equal(author.url(), 'about:blank#role0')
    assert.equal(reader.url(), 'about:blank#role1')
    for (const id of ['first', 'last'])
      await stop({ id, title: 'Check', checks: [], next: 'Proceed' })
  })
  const report = await fs.readFile(
    path.join(options.output, 'review.md'),
    'utf8',
  )
  assert.match(report, /    first\n/)
  assert.match(report, /    last\n/)
  assert.doesNotMatch(report, /stale|duplicate/)
})

test('desktop disconnect prevents proceeding beyond the checkpoint', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop({
        id: 'disconnect',
        title: 'Wait',
        checks: [],
        next: 'Proceed',
      })
      assert.fail('advanced')
    }),
    /Review interrupted/,
  )
})

test('a malformed Next cannot release the scenario', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop({
        id: 'malformed',
        title: 'Wait',
        checks: [],
        next: 'Proceed',
      })
      assert.fail('advanced')
    }),
    /Unsupported desktop command/,
  )
})

test('third role capture survives navigation, reordering and another page closing', async (t) => {
  const options = await fixture(t)
  options.roles.push('editor')
  const panes = ['role2', 'role1', 'role0'].map((slot) => ({
    url: () => 'about:blank#' + slot,
    context: () => ({
      newCDPSession: async () => ({
        send: async () => ({ data: Buffer.from(slot).toString('base64') }),
        detach: async () => {},
      }),
    }),
  }))
  options.chromium.connectOverCDP = async () => ({
    contexts: () => [{ pages: () => panes }],
    close: async () => {},
  })
  await review(options, async ({ editor, reader }, stop) => {
    editor.url = reader.url = () => 'about:blank'
    reader.isClosed = () => true
    await stop({ id: 'third', title: 'Review', checks: [], next: 'End' })
  })
  assert.equal(
    await fs.readFile(path.join(options.output, 'third-editor.png'), 'utf8'),
    'role2',
  )
  assert.deepEqual(
    (await fs.readdir(options.output)).filter((f) => f.endsWith('.png')),
    ['third-editor.png'],
  )
})

let playwright
try {
  playwright = require.resolve('@playwright/test', { paths: [process.cwd()] })
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error
}

test(
  'a real Playwright failure keeps its actual value before teardown',
  { skip: !playwright && 'Run from a Playwright Test project' },
  async (t) => {
    const options = await fixture(t)
    options.expect = require(playwright).expect
    await assert.rejects(
      review(options, async (_, stop) => {
        stop.expect('reader', false, 'Draft visible to reader').toBe(false)
        await stop({
          id: 'private-draft',
          title: 'Draft stays private',
          lookFor: 'A draft excerpt in the reader view',
          next: 'Publish',
        })
        stop.expect('author', 0, 'Published article count').toBe(1)
      }),
      /Received: 0/,
    )
    const report = await fs.readFile(
      path.join(options.output, 'review.md'),
      'utf8',
    )
    assert.match(
      report,
      /PASS reader — Draft visible to reader.*expected false, observed false/,
    )
    assert.match(report, /Look for — A draft excerpt in the reader view/)
    assert.match(
      report,
      /## watchpoint.final.*\n\n- FAIL author — Published article count.*expected 1, observed 0/,
    )
    assert.equal(report.split('Draft visible to reader').length, 2)
  },
)

test(
  'progress and skipped checks stay distinct from matcher results on retries',
  { skip: !playwright && 'Run from a Playwright Test project' },
  async (t) => {
    const options = await fixture(t)
    options.expect = require(playwright).expect
    await review(options, async (_, stop) => {
      await stop.progress('author', 'Checking revision', {
        record: true,
        source: 'tests/editor.behavior.md:12',
      })
      const expect = stop.forRole('author')
      expect({ revision: 1 }, 'Revision').toEqual({ revision: 1 })
      expect(false, 'Published').not.toBe(true)
      expect('private-string').toBe('private-string')
      expect(123).toBeTruthy()
      await expect(Promise.resolve(4), 'Read count').resolves.toBe(4)
      stop.skipped('reader', 'Article heading')
      await stop({ id: 'view', title: 'Inspected', next: 'Close' })
    })
    const report = await fs.readFile(
      path.join(options.output, 'review.md'),
      'utf8',
    )
    assert.match(report, /Retry 1/)
    assert.match(report, /tests\/editor\.behavior\.md:12/)
    assert.match(report, /author — Checking revision[\s\S]*## view/)
    assert.match(report, /PASS author — Revision.*observed unavailable/)
    assert.match(
      report,
      /PASS author — Published.*not.toBe.*expected true, observed false/,
    )
    assert.match(report, /PASS author .*toBeTruthy.*unsupported matcher/)
    assert.match(
      report,
      /Read count.*resolves.toBe.*expected 4, observed unavailable/,
    )
    assert.match(report, /SKIP reader — Article heading/)
    assert.doesNotMatch(report, /watchpoint.final|private-string/)
  },
)

test('uninstrumented errors escape after a terminal stop', async (t) => {
  const options = await fixture(t)
  const original = Error('Native failure')
  await assert.rejects(
    review(options, async () => {
      throw original
    }),
    (error) => error === original,
  )
  const report = await fs.readFile(
    path.join(options.output, 'review.md'),
    'utf8',
  )
  assert.match(report, /cannot resume/)
  assert.match(report, /Decision — skip/)
})

test('six named panes attach by slot regardless of discovery order', async (t) => {
  const options = await fixture(t)
  options.roles = [
    { id: 'accountOwner', name: 'Owner, East' },
    { id: 'guest', name: 'Guest 🐈' },
    'Review',
    'Billing',
    'QA',
    'Support',
  ]
  const panes = options.roles.map((_, i) => ({
    url: () => 'about:blank#role' + i,
  }))
  options.chromium.connectOverCDP = async () => ({
    contexts: () => [{ pages: () => [...panes].reverse() }],
    close: async () => {},
  })
  await review(options, async (pages, stop) => {
    assert.equal(pages.accountOwner, panes[0])
    assert.equal(pages.Support, panes[5])
    await stop({ id: 'many', title: 'Review', next: 'End' })
  })
})

test('no role list opens a single neutral browser', async (t) => {
  const options = await fixture(t)
  delete options.roles
  await review(options, async (pages, stop) => {
    assert.deepEqual(Object.keys(pages), ['Browser'])
    await stop({ id: 'solo', title: 'Review', next: 'End' })
  })
})

test('a closed selection preserves the note and remaining captures before resuming', async (t) => {
  const options = await fixture(t)
  const read = () => fs.readFile(path.join(options.output, 'review.md'), 'utf8')
  await review(options, async ({ author, reader }, stop) => {
    author.isClosed = () => true
    reader.context = () => ({
      newCDPSession: async () => ({
        send: async () => {
          assert.match(await read(), /    both/)
          return { data: 'YWJj' }
        },
        detach: async () => {},
      }),
    })
    await stop({ id: 'both', title: 'Visible', next: 'Hide' })
    const report = await read()
    assert.match(report, /Capture failed.*author/)
    assert.match(report, /!\[reader\]\(both-reader.png\)/)
    const saved = JSON.parse(
      await fs.readFile(path.join(options.output, 'replay.json'), 'utf8'),
    )
    assert.deepEqual(saved.findings.at(-1).screenshots, ['both-reader.png'])
    assert.equal(
      await fs.readFile(path.join(options.output, 'both-reader.png'), 'utf8'),
      'abc',
    )
  })
})

test('an interrupted review keeps the latest draft and unfinished checkpoint', async (t) => {
  const options = await fixture(t)
  options.source = 'tests/publish.spec.js'
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop({ id: 'typing', title: 'Edited', next: 'Publish' })
    }),
    /Review interrupted/,
  )
  const report = await fs.readFile(
    path.join(options.output, 'review.md'),
    'utf8',
  )
  assert.match(report, /tests\/publish.spec.js/)
  assert.match(report, /## typing/)
  assert.match(report, /Draft\s+new text/)
  assert.match(report, /Unfinished/)
  assert.doesNotMatch(report, /old text/)
})
