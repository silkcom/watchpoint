const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

test('automated-only excludes a manual scenario before any setup in either mode', () => {
  for (const mode of ['--continuous', '--headless']) {
    const result = spawnSync(
      process.execPath,
      [
        require.resolve('../cli.cjs'),
        mode,
        '--automated-only',
        '--',
        process.execPath,
        '-e',
        `require('./packages/playwright').review({scenario:'publish', humanRequired:true}, () => process.exit(3)).then(console.log)`,
      ],
      { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' },
    )
    assert.equal(result.status, 0)
    assert.match(result.stderr, /Excluded.*publish/)
    assert.match(result.stdout, /excluded/)
  }
})

const work = {
  id: 'approval',
  role: 'reader',
  action: 'Click Approve until green',
  next: 'Check color',
}

test('headless and undeclared handoffs fail explicitly', async (t) => {
  await assert.rejects(
    review({ humanRequired: true, desktop: null }, assert.fail),
    /Unverified/,
  )
  const options = await fixture(t)
  await assert.rejects(
    review(options, (_, stop) => stop.handoff(work)),
    /Undeclared/,
  )
})

const fs = require('node:fs/promises')
const path = require('node:path')
for (const valid of [false, true])
  test('Finished resumes verification with outcome ' + valid, async (t) => {
    const options = await fixture(t)
    options.humanRequired = true
    options.testInfo = {
      timeout: 100,
      setTimeout(ms) {
        this.timeout = ms
      },
    }
    const run = review(options, async (_, stop) => {
      await stop({ id: 'fast', title: 'Start', next: 'Approve' })
      await stop.handoff(work)
      assert(options.testInfo.timeout >= 550)
      if (!valid) throw Error('Approval failed')
      await stop({ id: 'routine', title: 'Approved', next: 'End' })
    })
    if (valid) await run
    else await assert.rejects(run, /Approval failed/)
    const report = await fs.readFile(
      path.join(options.output, 'review.md'),
      'utf8',
    )
    assert.match(report, /Finished/)
    assert.match(report, /optional comment/)
  })
