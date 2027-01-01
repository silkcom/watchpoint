const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')

test('launch preserves host environment, arguments, cwd, logs and failure status', () => {
  const result = spawnSync(
    process.execPath,
    [
      require.resolve('../cli.cjs'),
      '--',
      process.execPath,
      '-e',
      'console.log(process.cwd(), process.env.TEST_HOST, process.env.WP_DESKTOP, process.argv[1]); process.exit(42)',
      'two words',
    ],
    { cwd: __dirname, env: { TEST_HOST: 'isolated' }, encoding: 'utf8' },
  )
  assert.equal(result.status, 42)
  assert.equal(
    result.stdout.trim(),
    [
      __dirname,
      'isolated',
      'live',
      'two words',
    ].join(' '),
  )
})

test('all interactive modes use the gallery and headless stays independent', () => {
  for (const flags of [[], ['--live'], ['--continuous'], ['--target', 'a', 'b', 'c'], ['--headless']]) {
    const result = spawnSync(process.execPath, [
      require.resolve('../cli.cjs'), ...flags, '--', process.execPath, '-e',
      'const {WP_DESKTOP, WP_LIVE, WP_BROWSER, WP_HEADLESS} = process.env; console.log(JSON.stringify({WP_DESKTOP, WP_LIVE, WP_BROWSER, WP_HEADLESS}))',
    ], { encoding: 'utf8', env: { WP_DESKTOP: '/old', WP_BROWSER: 'webkit', WP_LIVE: '1' } })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), flags.includes('--headless')
      ? { WP_HEADLESS: '1' }
      : { WP_DESKTOP: 'live', WP_LIVE: '1', WP_BROWSER: 'chromium' })
  }
})
