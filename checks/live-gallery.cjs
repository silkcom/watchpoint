// Run with Node from a trusted Playwright project.
const assert = require('node:assert/strict')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { openGallery } = require('../packages/playwright/gallery.cjs')

async function verify() {
  await assert.rejects(
    openGallery({ browser: {}, chromium, headless: true }),
    /Playwright.*1.66.1/,
  )
  const browser = await chromium.launch()
  let gallery
  try {
    const page = await browser.newPage({
      viewport: { width: 800, height: 400 },
    })
    await page.setContent('<button onclick="window.open()">Open</button>')
    gallery = await openGallery({ browser, chromium, headless: true })
    const { view, name, ready, records } = gallery
    view.setDefaultTimeout(3000)
    await ready()
    const tile = view.locator('[data-id=p1]')
    assert.equal(await tile.locator('.name').textContent(), 'Participant 1')
    name(page.context(), 'Writer <b>')
    const popupEvent = page.waitForEvent('popup')
    await page.locator('button').click()
    const popup = await popupEvent
    await ready()
    assert.equal(await tile.locator('.name').textContent(), 'Writer <b>')
    const extra = view.locator('[data-id=p2]')
    assert.equal(await extra.locator('.page').textContent(), 'Page 2')
    assert.equal(await extra.locator('.name').textContent(), 'Writer <b>')
    assert.equal(records.get('p2').page, popup)
    assert.equal(await tile.getByRole('checkbox').count(), 0)
    await view.evaluate(() => document.body.classList.add('review'))
    await tile.getByRole('checkbox').check()
    await page.setContent(
      '<input style="position:fixed;inset:0;width:100%;height:100%">',
    )
    await tile.getByRole('button', { name: 'Focus' }).click()
    await extra.waitFor({ state: 'hidden' })
    await view.setViewportSize({ width: 740, height: 900 })
    await tile.locator('canvas').click()
    await view.keyboard.type('focus')
    await tile.getByRole('button', { name: 'Gallery' }).click()
    await extra.waitFor()
    await tile.locator('canvas').click()
    await view.keyboard.type('again')
    await page.waitForFunction(
      () => document.querySelector('input').value === 'focusagain',
      null,
      { timeout: 3000 },
    )
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, innerHeight]),
      [800, 400],
    )
    assert.equal(await tile.getByRole('checkbox').isChecked(), true)
    await popup.close()
    await extra.waitFor({ state: 'detached' })
    assert.equal(gallery.framesShown, 2)
    assert.equal(records.size, 1)
    const other = await browser.newContext()
    const busy = await other.newPage()
    await ready()
    const session = await other.newCDPSession(busy)
    const crashed = busy.waitForEvent('crash', { timeout: 3000 })
    session.send('Page.crash').catch(() => {})
    await crashed
    await assert.rejects(ready(), /crashed/)
    await busy.close()
    await ready()
    await view.close()
    await assert.rejects(ready(), /closed/)
  } finally {
    await gallery?.close()
    await browser.close()
  }
}
verify().catch(error => {
  console.error(error)
  process.exitCode = 1
})
