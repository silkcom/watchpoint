// Exercise the adapter inside an ordinary Playwright Test worker with a device preset.
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

async function main() {
  const host = { paths: [process.cwd()] }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'live-attach-'))
  const adapter = require.resolve('../packages/playwright')
  try {
    await fs.writeFile(path.join(dir, 'attach.spec.cjs'), `
      const { test, expect } = require('@playwright/test')
      const { review } = require(${JSON.stringify(adapter)})
      test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      test('keep the existing fixture', async ({ browser, page, playwright }, testInfo) => {
        let viewer
        await review({
          chromium: playwright.chromium, browser, attach: true, live: true,
          browserRevision: 'mobile-v1', viewerHeadless: true, testInfo,
          output: 'evidence', profile: 'profile', onViewer(view) { viewer = view },
        }, async (_, stop) => {
          expect(stop.browser).toBe(browser)
          stop.nameContext(page.context(), 'Reader')
          await page.setContent('<meta name="viewport" content="width=device-width"><h1>Mobile</h1>')
          expect(await page.evaluate(() => innerWidth)).toBe(390)
          expect(viewer.viewportSize().width).toBeGreaterThan(390)
          await expect(viewer.getByText('Reader', { exact: true })).toBeVisible()
          const other = await browser.newContext()
          try {
            await other.newPage()
            await expect(viewer.locator('#gallery canvas')).toHaveCount(2)
          } finally {
            await other.close()
          }
          await Promise.all([
            stop({ id: 'mobile', title: 'Mobile reader', next: 'Finish' }),
            viewer.getByRole('button', { name: 'Next', exact: true }).click(),
          ])
        })
        await expect(page.getByRole('heading')).toHaveText('Mobile')
        expect(viewer.isClosed()).toBe(true)
      })
    `)
    const env = { ...process.env }
    for (const key of Object.keys(env)) if (key.startsWith('WP_')) delete env[key]
    env.NODE_PATH = path.resolve(path.dirname(require.resolve('@playwright/test/package.json', host)), '../..')
    await promisify(execFile)(process.execPath, [
      require.resolve('@playwright/test/cli', host), 'test', '--workers=1', '--timeout=12000',
    ], { cwd: dir, env, timeout: 25000 })
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.stdout || error.message)
  process.exitCode = 1
})
