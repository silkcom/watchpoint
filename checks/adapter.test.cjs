const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { review } = require('../packages/playwright')

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'watchpoint-'))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  const desktop = path.join(temp, 'desktop')
  await fs.writeFile(
    desktop,
    '#!' +
      process.execPath +
      '\n' +
      (await fs.readFile(require.resolve('./panel.cjs'), 'utf8'))
        .split('\n')
        .slice(1)
        .join('\n'),
    { mode: 0o700 },
  )
  const panes = ['author', 'reader'].map((role) => ({
    url: () => 'about:blank#' + role,
  }))
  const chromium = {
    connectOverCDP: async () => ({
      contexts: () => [{ pages: () => panes }],
      close: async () => {},
    }),
  }
  return {
    desktop,
    chromium,
    output: path.join(temp, 'out'),
    profile: path.join(temp, 'profile'),
    scenario: 'publish',
    variant: 'draft',
    attempt: 2,
    roles: ['author', 'reader'],
  }
}

test('fresh stop replies alone advance the matching role pair', async (t) => {
  const options = await fixture(t)
  await review(options, async ({ author, reader }, stop) => {
    assert.equal(author.url(), 'about:blank#author')
    assert.equal(reader.url(), 'about:blank#reader')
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
  const panes = ['role2', 'reader', 'author'].map((slot) => ({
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
