const assert = require('node:assert/strict')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { openGallery } = require('../packages/playwright/gallery.cjs')

async function verify() {
  const browser = await chromium.launch()
  let gallery
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const origin = 'http://127.0.0.1/'
    await context.route(origin, route =>
      route.fulfill({
        contentType: 'text/html',
        body: '<button onclick="window.open(\'/\')">Open</button>',
      }),
    )
    await page.goto(origin)
    await page.evaluate(() => {
      localStorage.session = 'first'
    })
    gallery = await openGallery({ browser, chromium, headless: true })
    const { view, ready } = gallery
    view.setDefaultTimeout(3000)
    await ready()
    const first = view.locator('[data-id=p1]')
    await first.getByText('Focus').click()
    const [popup, tab] = await Promise.all([
      page.waitForEvent('popup'),
      context.waitForEvent('page'),
      page.getByText('Open').click(),
    ])
    assert.equal(popup, tab)
    assert.equal(await popup.opener(), page)
    const session = target => target.evaluate(() => localStorage.session)
    assert.equal(await session(popup), 'first')
    await ready()
    const arrival = view.getByRole('button', { name: /show new page/i })
    const second = view.locator('[data-id=p2]')
    assert.equal(await second.isVisible(), false)
    await arrival.click()
    await second.locator('canvas').waitFor()
    await second.getByText('Gallery').click()
    await first.waitFor()
    assert.equal(await arrival.isVisible(), false)

    const extra = await context.newPage()
    await extra.goto(origin)
    await ready()
    const third = view.locator('[data-id=p3]')
    await third.getByText('New', { exact: true }).waitFor()
    assert.equal(await session(extra), 'first')
    await arrival.click()
    assert.equal(await arrival.isVisible(), false)
    await first.waitFor()
    await popup.close()
    await extra.close()
    await page.close()
    await view.getByText('Waiting for pages').waitFor()
    assert.equal(await view.locator('#gallery canvas').count(), 0)
    const reopened = await context.newPage()
    await reopened.goto(origin)
    await ready()
    await view.locator('[data-id=p4] canvas').waitFor()
    assert.equal(await session(reopened), 'first')
    await context.close()
    await view.getByText('Waiting for pages').waitFor()
    assert.equal(await arrival.isVisible(), false)

    const pages = []
    for (const user of ['Sam', 'Sam', 'Lee']) {
      const peer = await browser.newContext()
      gallery.name(peer, user)
      await peer.route(origin, route => route.fulfill({ body: 'Local' }))
      const target = await peer.newPage()
      await target.goto(origin)
      assert.equal(await session(target), undefined)
      await target.evaluate(value => {
        localStorage.session = value
      }, user + pages.length)
      pages.push(target)
    }
    await ready()
    assert.deepEqual(await Promise.all(pages.map(session)), [
      'Sam0', 'Sam1', 'Lee2',
    ])
    const labels = await view.locator('#gallery .bar').allInnerTexts()
    assert.equal(labels.length, 3)
    assert.match(labels[0], /Sam/)
    assert.match(labels[1], /Sam/)
    assert.match(labels[2], /Lee/)
    assert.notEqual(labels[0], labels[1])
    await pages[0].close()
    await view.locator('[data-id=p5]').waitFor({ state: 'detached' })
    await arrival.click()
    await arrival.click()
    assert.equal(await arrival.isVisible(), false)
  } finally {
    await gallery?.close()
    await browser.close()
  }
}

verify().catch(error => {
  console.error(error)
  process.exitCode = 1
})
