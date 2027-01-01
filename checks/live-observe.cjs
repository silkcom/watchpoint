const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')
const host = { paths: [process.cwd()] }
const { chromium } = require(require.resolve('playwright', host))
const { bindBrowser, observeBrowser } = require('../packages/playwright/observe.cjs')

const spec = `
const { test, expect } = require('@playwright/test')
test('independent sessions', async ({ browser, page }) => {
  const other = await browser.newContext()
  const phone = await other.newPage()
  await page.context().setOffline(true)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  expect(await phone.evaluate(() => navigator.onLine)).toBe(true)
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => { window.open('about:blank') }),
  ])
  expect(await popup.opener()).toBe(page)
  await popup.close()
  await other.close()
})
`

async function check(browser, dir) {
  const before = await browser.newPage()
  const opened = []
  const closed = []
  const observer = observeBrowser(browser, {
    onPage: record => opened.push(record),
    onClose: record => closed.push(record),
  })
  assert.equal(opened[0].page, before)
  await before.close()
  const endpoint = await bindBrowser(browser)
  assert.equal(new URL(endpoint).hostname, '127.0.0.1')
  await fs.writeFile(path.join(dir, 'session.spec.cjs'), spec)
  await fs.writeFile(path.join(dir, 'playwright.config.cjs'), `
    module.exports = { use: { connectOptions: { wsEndpoint: process.env.ENDPOINT } } }
  `)
  const testDir = path.dirname(require.resolve('@playwright/test/package.json', host))
  await promisify(execFile)(process.execPath, [
    require.resolve('@playwright/test/cli', host), 'test', '--workers=1', '--timeout=10000',
  ], {
    cwd: dir,
    env: { ...process.env, ENDPOINT: endpoint, NODE_PATH: path.resolve(testDir, '../..') },
    timeout: 30000,
  })
  assert.equal(opened.length, 4)
  assert.equal(new Set(opened.map(record => record.id)).size, 4)
  const [, page, phone, popup] = opened
  assert.notEqual(page.participant, phone.participant)
  assert.equal(page.participant, popup.participant)
  assert.deepEqual(opened.map(record => record.number), [1, 1, 1, 2])
  assert.deepEqual(closed.map(record => record.id), [opened[0].id, popup.id, phone.id, page.id])
  observer.dispose()
}

async function naming(browser) {
  const context = await browser.newContext()
  const first = await context.newPage()
  const opened = []
  const renamed = []
  const errors = []
  const observer = observeBrowser(browser, {
    onPage: record => opened.push(record),
    onRename(record) {
      renamed.push(record)
      throw Error('rename failed')
    },
    async onClose() { throw Error('close failed') },
    onError: error => errors.push(error.message),
  })
  const id = opened[0].id
  observer.name(context, 'Buyer')
  assert.equal(renamed[0].id, id)
  assert.equal(renamed[0].page, first)
  assert.equal(renamed[0].name, 'Buyer')
  await context.newPage()
  assert.equal(opened[1].name, 'Buyer')
  await first.close()
  assert.deepEqual(errors, ['rename failed', 'close failed'])
  observer.dispose()
  await context.newPage()
  assert.equal(opened.length, 2)
  await context.close()
}

async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'live-observe-'))
  try {
    const browser = await chromium.launch({ args: ['--use-mock-keychain'] })
    try {
      await check(browser, dir)
      await naming(browser)
    } finally {
      await browser.close()
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.stdout || error)
  process.exitCode = 1
})
