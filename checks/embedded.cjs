// Run from an existing Playwright project with WP_PORT pointing at the disposable probe.
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { strict: assert } = require('node:assert')
const http = require('node:http')

async function verify() {
  const port = Number(process.env.WP_PORT)
  assert(Number.isInteger(port) && port > 1023 && port < 65536)
  const server = http.createServer((_, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end(
      '<label>Role<input></label><button onclick="document.title=document.querySelector(\'input\').value">Set</button>',
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  try {
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, {
      timeout: 8000,
    })
    try {
      const pages = browser.contexts().flatMap((c) => c.pages())
      assert.ok(pages.length > 0)
      const roles = pages.map((_, i) => 'role' + i)
      for (const role of roles) {
        const page = pages.find((p) => p.url() === 'about:blank#' + role)
        assert(page, 'Expected fresh pane for ' + role)
        page.setDefaultTimeout(4000)
        await page.goto(base + '/' + role)
        await page.getByRole('textbox').click()
        await page.keyboard.type(role)
        await page.getByRole('button').click()
        assert.equal(await page.title(), role)
        await page.evaluate((r) => {
          document.cookie = 'role=' + r + '; path=/'
          localStorage.setItem('role', r)
        }, role)
      }
      for (const page of pages) {
        const role = new URL(page.url()).pathname.slice(1)
        await page.reload()
        assert.deepEqual(
          await page.evaluate(() => [document.cookie, localStorage.role]),
          ['role=' + role, role],
        )
        await page.getByRole('textbox').fill('resumed')
        await page.getByRole('button').click()
        assert.equal(await page.title(), 'resumed')
        assert((await page.screenshot()).length > 100)
      }
      console.log(
        'Passed live Chromium panes, typed input, clicks, same-origin cookie and local storage isolation, reload, resume and capture.',
      )
    } finally {
      await browser.close()
    }
  } finally {
    server.close()
  }
}
verify().catch((error) => {
  console.error(
    error.name,
    error.message.split('\n')[0].replace(/(ws|http)s?:\/\/\S+/g, '[endpoint]'),
  )
  process.exitCode = 1
})
