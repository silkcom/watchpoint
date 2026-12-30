const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

const target = {
  scenario: 'publish',
  variant: 'draft',
  id: 'loop',
  occurrence: 2,
}
const step = { title: 'Review', next: 'Proceed' }
const read = (options) =>
  fs.readFile(path.join(options.output, 'review.md'), 'utf8')

test('a fresh run seeks a stable occurrence across new steps, failures and required work', async (t) => {
  const options = await fixture(t)
  await review({ ...options, target, humanRequired: true }, async (_, stop) => {
    await stop({ ...step, id: 'inserted' })
    await stop({ ...step, id: 'problem', checks: ['FAIL author'] })
    await stop.handoff({
      id: 'approval',
      role: 'reader',
      action: 'Click Approve until green',
      next: 'Proceed',
    })
    await stop({ ...step, id: 'manual', required: true })
    await stop({ ...step, id: 'loop', occurrence: 1 })
    await stop({ ...step, id: 'loop', occurrence: 2 })
    await stop({ ...step, id: 'after' })
  })
  const report = await read(options)
  assert.match(report, /## inserted/)
  assert.doesNotMatch(report, /    inserted/)
  assert.match(report, /    problem/)
  assert.match(report, /    manual/)
  assert.match(report, /## loop@1[^#]+Decision — automatic/)
  assert.match(report, /## loop@2[^#]+Decision — next/)
  assert.match(report, /    after/)
})

test('an absent occurrence is reported and fails the review', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review({ ...options, target }, async (_, stop) => {
      await stop({ ...step, id: 'loop', occurrence: 1 })
    }),
    /Missing target/,
  )
  assert.match(await read(options), /Missing target.*loop@2/)
})

test('ambiguous loop target fails before advancing', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review(
      { ...options, target: { ...target, occurrence: undefined } },
      async (_, stop) => {
        await stop({ ...step, id: 'loop', occurrence: 1 })
      },
    ),
    /Ambiguous target/,
  )
  assert.match(await read(options), /Ambiguous target/)
})

test('wrong variant never executes scenario actions', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review({ ...options, target: { ...target, variant: 'other' } }, () =>
      assert.fail('ran'),
    ),
    /Unreachable target/,
  )
})

test('an earlier exception stays primary and marks the target unreachable', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review({ ...options, target }, () => {
      throw Error('failure')
    }),
    /failure/,
  )
  assert.match(await read(options), /Unreachable target.*loop@2/)
})

test('launcher passes a named occurrence to the project', () => {
  const result = require('node:child_process').spawnSync(
    process.execPath,
    [
      require.resolve('../cli.cjs'),
      '--target',
      'publish',
      'draft',
      'loop',
      '2',
      '--automated-only',
      '--',
      process.execPath,
      '-e',
      'if (process.env.WP_AUTOMATED_ONLY !== "1") process.exit(3); console.log(process.env.WP_TARGET)',
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), target)
})
