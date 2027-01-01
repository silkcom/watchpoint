// Run from a host with @playwright/test and both Chromium binaries installed.
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const run = promisify(execFile)

async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'watch-cli-'))
  const host = path.dirname(require.resolve('@playwright/test/package.json', {
    paths: [process.cwd()],
  }))
  try {
    await fs.symlink(path.resolve(host, '../..'), path.join(root, 'node_modules'))
    await fs.writeFile(path.join(root, 'watch.spec.cjs'), `
      const { test, expect } = require('@playwright/test')
      test('live', async ({ page }) => {
        await page.setContent('<button>Ready</button>')
        await expect(page.getByRole('button')).toBeVisible()
        await page.waitForTimeout(500)
      })
    `)
    const cli = require.resolve('../cli.cjs')
    const { stderr } = await run(process.execPath, [
      cli, '--watch', '--', process.execPath, require.resolve('@playwright/test/cli', {
        paths: [root],
      }), 'test', '--workers=1',
    ], { cwd: root, timeout: 30000 })
    assert.match(stderr, /Watchpoint observed 1 page/)
    // A bound Chromium endpoint otherwise accepts a Firefox client and
    // Playwright reports a passing Firefox run backed by Chromium.
    await assert.rejects(run(process.execPath, [
      cli, '--watch', '--', process.execPath, require.resolve('@playwright/test/cli', {
        paths: [root],
      }), 'test', '--workers=1', '--browser=firefox',
    ], { cwd: root, timeout: 15000 }), error => {
      assert.match(error.stderr, /requires Chromium/)
      return true
    })
    await fs.writeFile(path.join(root, 'playwright.config.cjs'),
      "module.exports = { use: { channel: 'chrome' } }")
    await assert.rejects(run(process.execPath, [
      cli, '--watch', '--', process.execPath, require.resolve('@playwright/test/cli', {
        paths: [root],
      }), 'test', '--workers=1',
    ], { cwd: root, timeout: 15000 }), error => {
      assert.match(error.stderr, /custom browser channel/)
      return true
    })
    await assert.rejects(run(process.execPath, [
      cli, '--watch', '--', process.execPath, '-e', 'process.exit(42)',
    ], { cwd: root, timeout: 15000 }), { code: 42 })
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
