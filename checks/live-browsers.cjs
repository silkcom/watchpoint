// Run in a disposable Playwright Test project with all three engines installed.
// Pass chrome explicitly on hosts with Google Chrome.
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const run = require('node:util').promisify(execFile)
const { review } = require('../packages/playwright')
const { begin } = require('../packages/playwright/approvals.cjs')
const host = { paths: [process.cwd()] }
const playwright = require(require.resolve('playwright', host))
const labels = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit', chrome: 'Google Chrome' }

async function managed(root, name) {
  const output = path.join(root, name)
  const approval = begin(path.join(root, 'reviews'), 'same-key', __filename, false)
  process.env.WP_REVIEW_SESSION = approval.session
  let view, timeout, decision
  try {
    await review({
      playwright, browserName: name, live: true, viewerHeadless: true,
      output, profile: output + '-profile',
      contextOptions: { Browser: { viewport: { width: 720, height: 480 } } },
      onViewer(page) {
        view = page
        view.setDefaultTimeout(5000)
        timeout = setTimeout(() => view.close().catch(() => {}), 18000)
      },
    }, async ({ Browser: page }, stop) => {
      assert.equal(stop.browser.browserType().name(), name === 'chrome' ? 'chromium' : name)
      assert.equal(await view.title(), 'Watchpoint · ' + labels[name])
      await page.setContent('<body style="background:blue"><input style="position:fixed;inset:40%">')
      const canvas = view.locator('canvas').first()
      const color = channel => view.waitForFunction(i =>
        document.querySelector('canvas')?.getContext('2d').getImageData(60,60,1,1).data[i] > 220, channel)
      await color(2)
      await page.evaluate(() => document.body.style.background = 'red')
      await color(0)
      await canvas.click()
      await view.keyboard.type('hello')
      await page.waitForFunction(() => document.querySelector('input').value === 'hello', null, { timeout: 3000 })
      const [popup] = await Promise.all([
        page.waitForEvent('popup', { timeout: 3000 }),
        page.evaluate(() => Boolean(window.open('about:blank'))),
      ])
      const second = view.locator('[data-id=p2]')
      await second.waitFor()
      const button = name => view.getByRole('button', { name, exact: true }).click()
      await Promise.all([
        stop({ id: 'tabs', title: 'Two pages', next: 'Close' }),
        second.getByRole('checkbox').check().then(() => button('Next')),
      ])
      await popup.close()
      await second.waitFor({ state: 'detached' })
      const touch = await stop.browser.newPage({ hasTouch: true })
      await touch.setContent('<script>addEventListener("touchstart", () => window.touched = true)</script>')
      await view.locator('[data-id=p3] canvas').click()
      await touch.waitForFunction(() => window.touched, null, { timeout: 3000 })
      await touch.close()
      // Isolated test approval only. Changing engines must bring back the prompt.
      decision = button('Approve').catch(async error => {
        await view.close().catch(() => {})
        return error
      })
    })
    assert.equal(await decision, undefined)
    approval.finish(true)
    const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
    assert.ok(report.includes('Browser ' + labels[name]))
    assert.match(report, /Decision — approve/)
    assert.ok((await fs.stat(path.join(output, 'tabs-p2.png'))).size > 100)
  } finally {
    delete process.env.WP_REVIEW_SESSION
    clearTimeout(timeout)
  }
}

async function worker(root, name) {
  const engine = name === 'chrome' ? 'chromium' : name
  const use = { browserName: engine, ...(name === 'chrome' && { channel: name }) }
  await fs.writeFile(path.join(root, 'playwright.config.cjs'), 'module.exports = ' + JSON.stringify({ use }))
  for (const mode of [['--live', '--continuous'], ['--watch']]) {
    const result = await run(process.execPath, [
      require.resolve('../cli.cjs'), ...mode, '--browser', name, '--', process.execPath,
      require.resolve('@playwright/test/cli', host), 'test', '--workers=1', '--timeout=15000',
    ], { cwd: root, timeout: 30000, env: { ...process.env, TMPDIR: root } })
    assert.match(result.stdout, /1 passed/)
    if (mode[0] === '--watch') assert.match(result.stderr, /Watchpoint observed 1 page/)
  }
}

async function check(root) {
  for (const key of Object.keys(process.env)) if (key.startsWith('WP_')) delete process.env[key]
  const modules = path.resolve(path.dirname(require.resolve('@playwright/test/package.json', host)), '../..')
  await fs.symlink(modules, path.join(root, 'node_modules'))
  await fs.writeFile(path.join(root, 'fixture.spec.cjs'), `
    const { test, expect } = require('@playwright/test')
    const { review } = require(${JSON.stringify(require.resolve('../packages/playwright'))})
    test('existing fixture', async ({ browser, page, playwright }, testInfo) => {
      async function journey() {
        const engine = process.env.WP_BROWSER
        const ua = await page.evaluate(() => navigator.userAgent)
        expect(ua).toContain(engine === 'firefox' ? 'Firefox/' :
          engine === 'webkit' ? 'Version/' : 'Chrome/')

        await page.setContent('<button>Loaded</button>')
        await expect(page.getByRole('button')).toBeVisible()
        await page.waitForTimeout(450)
      }
      if (!process.env.WP_LIVE) return journey()
      await review({
        playwright, browser, attach: true, testInfo,
        output: testInfo.outputPath('report'), profile: testInfo.outputPath('profile'),
      }, async (_, stop) => {
        await journey()
        await stop({ id: 'loaded', title: 'Loaded', next: 'Finish' })
      })
    })
  `)
  const chromium = await playwright.chromium.launch()
  try {
    await assert.rejects(review({
      playwright, live: true, browserName: 'firefox', browser: chromium, attach: true,
    }, assert.fail), /matching Firefox/)
  } finally {
    await chromium.close()
  }
  const requested = process.argv.slice(2)
  for (const name of requested.length ? requested : ['chromium','firefox','webkit']) {
    console.log(name, 'managed')
    await managed(root, name)
    console.log(name, 'attached and passive')
    await worker(root, name)
  }
}

fs.mkdtemp(path.join(os.tmpdir(), 'browser-check-')).then(root =>
  check(root).finally(() => fs.rm(root, { recursive: true, force: true })),
).catch(error => {
  console.error(error.stdout, error.stderr, error)
  process.exitCode = 1
})
