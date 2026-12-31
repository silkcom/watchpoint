const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

const read = (options) =>
  fs.readFile(path.join(options.output, 'review.md'), 'utf8')
test('repair resumes once and retains original failure', async (t) => {
  const options = await fixture(t)
  const original = Error('private')
  const actions = []
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop.recover(
        { id: 'repair', title: 'Publish draft', next: 'Verify' },
        async () => {
          actions.push('publish')
          throw original
        },
      )
      actions.push('verify')
    }),
    (err) => err === original,
  )
  assert.deepEqual(actions, ['publish', 'verify'])
  const report = await read(options)
  assert.match(report, /FAIL/)
  assert.match(report, /repaired manually/)
  assert.doesNotMatch(report, /private|Scenario complete/)
})
for (const decision of ['skip', 'end'])
  test(decision + ' saves evidence before teardown', async (t) => {
    const options = await fixture(t)
    const original = Error('private')
    const events = []
    options.onDecision = (choice) => events.push(choice)
    await assert.rejects(
      review(options, async ({ author }, stop) => {
        author.context = () => ({
          newCDPSession: async () => ({
            send: async () => {
              events.push('capture')
              return { data: 'YWJj' }
            },
            detach: async () => {},
          }),
        })
        if (decision === 'skip') throw original
        await stop.recover(
          { id: 'abort', title: 'Publish', next: 'Review' },
          () => {
            throw original
          },
        )
        events.push('resumed')
      }),
      (err) => err === original,
    )
    assert.deepEqual(events, ['capture', decision])
    assert.match(await read(options), /investigate/)
  })

test('unattended verification ends on failure without pretending a reviewer repaired it', async (t) => {
  const options = await fixture(t)
  const original = Error('private')
  const before = process.env.WP_VERIFY
  process.env.WP_VERIFY = '1'
  t.after(() => {
    if (before === undefined) delete process.env.WP_VERIFY
    else process.env.WP_VERIFY = before
  })
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop.recover(
        { id: 'repair', title: 'Publish draft', next: 'Verify' },
        async () => {
          throw original
        },
      )
      assert.fail('must stop')
    }),
    (err) => err === original,
  )
  const report = await read(options)
  assert.match(report, /Verification stopped on failure/)
  assert.doesNotMatch(report, /repaired manually|Scenario complete|private/)
})
