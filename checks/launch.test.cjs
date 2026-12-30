const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const path = require('node:path')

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
      path.resolve(
        __dirname,
        '../probe/build/Watchpoint.app/Contents/MacOS/Watchpoint',
      ),
      'two words',
    ].join(' '),
  )
})
