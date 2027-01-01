const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

const read = (options) =>
  fs.readFile(path.join(options.output, 'review.md'), 'utf8')
const step = (id) => ({ id, title: 'Review', next: 'Proceed' })

test('viewer loss during automation leaves the last decision intact and unfinished', async (t) => {
  const options = await fixture(t)
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop(step('loss'))
      await delay(200)
    }),
    /interrupted/,
  )
  const report = await read(options)
  assert.match(report, /Decision — next/)
  assert.doesNotMatch(report, /Scenario complete/)
})

test('handoff decisions cannot release ordinary checkpoints', async (t) => {
  const options = await fixture(t)
  await assert.rejects(review(options, async (_, stop) => await stop(step('invalid'))),
    /Unsupported review decision/)
  assert.doesNotMatch(await read(options), /Scenario complete/)
})

test('target diagnostics preserve an interrupted draft', async (t) => {
  const options = await fixture(t)
  options.target = { scenario: 'publish', variant: 'draft', id: 'later' }
  await assert.rejects(
    review(
      options,
      async (_, stop) => await stop({ ...step('typing'), required: true }),
    ),
    /interrupted/,
  )
  const report = await read(options)
  assert.match(report, /new text/)
  assert.match(report, /Unreachable target/)
})

test('interrupted replacement never overwrites a completed entry or pending snapshot', async (t) => {
  const options = await fixture(t)
  const temp = path.join(options.output, 'review.md.tmp')
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop(step('saved'))
      await fs.writeFile(temp, 'partial write', { mode: 0o600 })
      await stop(step('later'))
    }),
    { code: 'EEXIST' },
  )
  assert.equal(await fs.readFile(temp, 'utf8'), 'partial write')
  const report = await read(options)
  assert.match(report, /    saved/)
  assert.doesNotMatch(report, /## later|Scenario complete/)
  assert.equal(
    (await fs.stat(path.join(options.output, 'review.md'))).mode & 0o077,
    0,
  )
})

test(
  'worker death leaves the report unfinished',
  { timeout: 10000 },
  async (t) => {
    const options = await fixture(t)
    const child = require('node:child_process').spawn(
      process.execPath,
      [
        '-e',
        `
 const {review}=require('./packages/playwright')
 const options=JSON.parse(process.argv[1])
 options.chromium=require('./checks/fixture.cjs').driver()
 review(options,async (_,stop)=>{
 await stop({id:'worker',title:'Ready',next:'Review'})
 process.kill(process.pid,'SIGKILL')
 })
 `,
        JSON.stringify(options),
      ],
      { cwd: path.resolve(__dirname, '..'), stdio: 'ignore' },
    )
    const [code, signal] = await require('node:events').once(child, 'exit')
    assert.equal(signal, 'SIGKILL')
    const report = await read(options)
    assert.match(report, /    worker/)
    assert.doesNotMatch(report, /Scenario complete/)
  },
)
