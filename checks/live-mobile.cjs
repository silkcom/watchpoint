// Run with Node from a trusted Chromium Playwright host.
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { openGallery } = require('../packages/playwright/gallery.cjs')

async function verify() {
  const browser = await chromium.launch()
  let gallery
  try {
    const desktop = await browser.newPage({
      viewport: { width: 1024, height: 640 },
    })
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
      userAgent: 'Watchpoint mobile check',
    })
    for (const page of [desktop, mobile]) {
      page.setDefaultTimeout(3000)
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body{height:3000px}button{position:fixed;inset:40%;}</style>
        <button onclick="tapped++">Tap</button>
        <script>
          window.tapped = 0
          document.onpointerdown = event => window.pointer = event.pointerType
          document.addEventListener('touchstart', event => window.startY = event.touches[0].clientY)
        </script>`)
    }
    gallery = await openGallery({ browser, chromium, headless: true })
    const { view, ready } = gallery
    await ready()
    async function emulation(page) {
      return page.evaluate(() => [
        innerWidth,
        innerHeight,
        screen.orientation.type,
        devicePixelRatio,
        navigator.maxTouchPoints,
        navigator.userAgent,
      ])
    }
    assert.deepEqual(await emulation(mobile), [
      390,
      844,
      'portrait-primary',
      3,
      1,
      'Watchpoint mobile check',
    ])
    assert.deepEqual((await emulation(desktop)).slice(0, 5), [
      1024,
      640,
      'landscape-primary',
      1,
      0,
    ])
    const phone = view.locator('[data-id=p2] canvas')
    const monitor = view.locator('[data-id=p1] canvas')
    await phone.click()
    await mobile.waitForFunction(() => tapped === 1)
    assert.equal(await mobile.evaluate(() => pointer), 'touch')
    await monitor.click()
    await desktop.waitForFunction(() => tapped === 1)
    assert.equal(await desktop.evaluate(() => pointer), 'mouse')
    await view.setViewportSize({ width: 930, height: 690 })
    await view.locator('[data-id=p2] button').click()
    const box = await phone.boundingBox()
    const x = box.x + box.width / 2
    await view.mouse.move(x, box.y + box.height * 0.75)
    await view.mouse.down()
    await view.mouse.move(x, box.y + box.height * 0.25, { steps: 8 })
    await view.mouse.up()
    await mobile.waitForFunction(() => scrollY > 100)

    assert.ok(Math.abs((await mobile.evaluate(() => window.startY)) - 633) < 3)
    assert.equal(await desktop.evaluate(() => scrollY), 0)
    assert.deepEqual(await emulation(mobile), [
      390,
      844,
      'portrait-primary',
      3,
      1,
      'Watchpoint mobile check',
    ])
    await view.locator('[data-id=p2] button').click()
    // Pause only this target's JS. Chromium can ignore Page.setWebLifecycleState
    // on visible pages, so require actual paused and resumed events.
    const session = await mobile.context().newCDPSession(mobile)
    await session.send('Debugger.enable')
    const signal = AbortSignal.timeout(3000)
    const paused = once(session, 'Debugger.paused', { signal })
    await mobile.evaluate(() =>
      setTimeout(() => {
        debugger
      }, 0),
    )
    await paused
    const resumed = once(session, 'Debugger.resumed', { signal })
    try {
      await monitor.click()
      await desktop.waitForFunction(() => tapped === 2)
    } finally {
      await session.send('Debugger.resume')
      await resumed
      await session.detach()
    }
    await view.setViewportSize({ width: 1024, height: 768 })
    await phone.click()
    await mobile.waitForFunction(() => tapped === 2)
    await ready()
  } finally {
    await gallery?.close()
    await browser.close()
  }
}
verify().catch(error => {
  console.error(error)
  process.exitCode = 1
})
