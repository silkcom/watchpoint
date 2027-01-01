const assert = require('node:assert/strict')
const { once } = require('node:events')
const http = require('node:http')
const { bindBrowser, observeBrowser } = require('../packages/playwright/observe.cjs')

async function verifyControls(browser) {
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'text/html')
    res.end('online')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const contexts = []
  try {
    for (const owner of ['one', 'two']) {
      const context = await browser.newContext({
        storageState: {
          cookies: [{
            name: 'owner', value: owner, domain: '127.0.0.1', path: '/',
            expires: -1, httpOnly: false, secure: false, sameSite: 'Lax',
          }],
          origins: [{ origin, localStorage: [{ name: 'owner', value: owner }] }],
        },
      })
      contexts.push(context)
      await context.routeWebSocket('**/chat', socket => {
        socket.onMessage(message => socket.send(owner + ':' + message))
      })
      const page = await context.newPage()
      await page.goto(origin)
    }

    const [one, two] = contexts
    const [a, b] = contexts.map(context => context.pages()[0])
    const storage = page => page.evaluate(() => [document.cookie, localStorage.owner])
    assert.deepEqual(await storage(a), ['owner=one', 'one'])
    assert.deepEqual(await storage(b), ['owner=two', 'two'])

    await one.grantPermissions(['geolocation'], { origin })
    const permission = page => page.evaluate(async () =>
      (await navigator.permissions.query({ name: 'geolocation' })).state)
    assert.equal(await permission(a), 'granted')
    assert.notEqual(await permission(b), 'granted')

    await one.route('**/status', route => route.fulfill({ body: 'routed' }))
    await one.route('**/broken', route => route.abort('failed'))
    const request = (page, url) => page.evaluate(
      path => fetch(path).then(res => res.text(), () => 'failed'), url)
    assert.equal(await request(a, '/status'), 'routed')
    assert.equal(await request(b, '/status'), 'online')
    assert.equal(await request(a, '/broken'), 'failed')
    assert.equal(await request(b, '/broken'), 'online')

    await one.setOffline(true)
    assert.equal(await request(a, '/ping'), 'failed')
    assert.equal(await request(b, '/ping'), 'online')
    await one.setOffline(false)
    assert.equal(await request(a, '/ping'), 'online')

    const exchange = page => page.evaluate(() => new Promise((resolve, reject) => {
      const socket = new WebSocket('/chat')
      const timeout = setTimeout(() => reject(Error('socket timed out')), 5000)
      socket.onopen = () => socket.send('ping')
      socket.onmessage = event => {
        clearTimeout(timeout)
        socket.close()
        resolve(event.data)
      }
      socket.onerror = () => reject(Error('socket failed'))
    }))
    assert.deepEqual(await Promise.all([exchange(a), exchange(b)]), ['one:ping', 'two:ping'])

    await one.clock.setFixedTime(1000)
    await two.clock.setFixedTime(2000)
    const time = page => page.evaluate(() => Date.now())
    assert.deepEqual(await Promise.all([time(a), time(b)]), [1000, 2000])

    const session = await one.newCDPSession(a)
    await session.send('Runtime.evaluate', { expression: 'document.title = "CDP"' })
    await session.detach()
    assert.deepEqual(await Promise.all([a.title(), b.title()]), ['CDP', ''])
  } finally {
    server.close()
    server.closeAllConnections()
    await Promise.all(contexts.map(context => context.close()))
  }
}

async function main() {
  const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }))
  const host = await chromium.launch({ args: ['--use-mock-keychain'] })
  try {
    await verifyControls(host)
    const seen = new Set()
    const observer = observeBrowser(host, {
      onPage: record => seen.add(record.participant),
    })
    const client = await chromium.connect(await bindBrowser(host))
    try {
      await verifyControls(client)
      assert.equal(seen.size, 2)
    } finally {
      observer.dispose()
      await client.close()
    }
  } finally {
    await host.close()
  }
}

module.exports = { verifyControls }

if (require.main === module) main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
