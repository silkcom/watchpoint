const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')

function launch(mode) {
  return spawnSync(
    process.execPath,
    [
      require.resolve('../cli.cjs'),
      mode,
      '--',
      process.execPath,
      '-e',
      'console.log(!!process.env.WP_DESKTOP, process.env.WP_CONTINUOUS); process.exit(17)',
    ],
    { encoding: 'utf8', env: { WP_DESKTOP: 'inherited', WP_CONTINUOUS: '1' } },
  )
}

test('headless runs the ordinary project command without review flags', () => {
  const result = launch('--headless')
  assert.equal(result.status, 17)
  assert.equal(result.stdout.trim(), 'false undefined')
})

test('continuous launches visible review at full speed', () => {
  const result = launch('--continuous')
  assert.equal(result.status, 17)
  assert.equal(result.stdout.trim(), 'true 1')
})

const fs = require('node:fs/promises')
const path = require('node:path')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

test('Continue displays routine evidence and waits at required work, Next resumes inspection', async (t) => {
  const options = await fixture(t)
  await review(options, async (_, stop) => {
    for (const id of ['fast', 'routine', 'required', 'last'])
      await stop({
        id,
        title: 'Check',
        next: 'Proceed',
        required: id === 'required',
      })
  })
  const report = await fs.readFile(
    path.join(options.output, 'review.md'),
    'utf8',
  )
  assert.match(report, /## routine/)
  assert.doesNotMatch(report, /    routine|duplicate/)
  assert.match(report, /    required/)
  assert.match(report, /    last/)
})

test('continuous waits for failure evidence before rethrowing the original assertion', async (t) => {
  const original = Error('Assertion failed')
  const options = await fixture(t)
  options.expect = () => ({
    toBe() {
      throw original
    },
  })
  await assert.rejects(
    review(options, async (_, stop) => {
      await stop({ id: 'fast', title: 'Start', next: 'Verify' })
      stop.expect('reader', false).toBe(true)
    }),
    (error) => error === original,
  )
  const report = await fs.readFile(
    path.join(options.output, 'review.md'),
    'utf8',
  )
  assert.match(report, /    investigate watchpoint.final/)
})

test('live backend is explicit and leaves tracked mode available', () => {
  const result = launch('--live')
  assert.equal(result.status, 17)
  assert.equal(result.stdout.trim(), 'true undefined')
  const host = spawnSync(process.execPath, [
    require.resolve('../cli.cjs'), '--live', '--continuous', '--',
    process.execPath, '-e', 'console.log(process.env.WP_LIVE, process.env.WP_CONTINUOUS)',
  ], { encoding: 'utf8' })
  assert.equal(host.stdout.trim(), '1 1')
})

test('select a single live browser and leave project arguments intact', () => {
  function select(...flags) {
    return spawnSync(process.execPath, [
      require.resolve('../cli.cjs'), ...flags, '--', process.execPath, '-e',
      'console.log(process.env.WP_BROWSER, process.env.WP_LIVE, process.argv[1])',
      '--', '--browser=project',
    ], { encoding: 'utf8' })
  }
  assert.equal(select('--browser', 'firefox').stdout.trim(), 'firefox 1 --browser=project')
  assert.equal(select('--live', '--browser=webkit', '--continuous').stdout.trim(), 'webkit 1 --browser=project')
  assert.equal(select('--live').stdout.trim(), 'chromium 1 --browser=project')
  for (const args of [['--browser'], ['--browser=safari'], ['--browser=chrome', '--browser=webkit'], ['--headless', '--browser=chrome']])
    assert.equal(select(...args).status, 2)
})
