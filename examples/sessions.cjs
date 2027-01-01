// Run from a Playwright project, directly or via cli.cjs --live.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { review } = require('../packages/playwright')

const roles = [
  { id: 'desk', name: 'Alex · Desktop' },
  { id: 'phone', name: 'Jo · Phone' },
  { id: 'second', name: 'Alex · Laptop' },
]
const contextOptions = {
  desk: { viewport: { width: 1440, height: 900 } },
  phone: {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    userAgent: 'Watchpoint demo mobile', isMobile: true, hasTouch: true,
  },
  second: { viewport: { width: 1024, height: 768 } },
}

function serve(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.url === '/ping') return res.end('online')
  const login = new Map([['/alex', 'Alex'], ['/jo', 'Jo']]).get(req.url)
  if (login) res.setHeader('Set-Cookie', 'user=' + login + '; HttpOnly; Path=/')
  const user = login || (/user=(Alex|Jo)/.exec(req.headers.cookie)?.[1] ?? 'Guest')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body { background:#eef3f4; color:#132e40; margin:0; font:20px system-ui }
      main { margin:8vh auto; width:min(80%,640px) }
      article { background:#145e62; color:white; padding:32px; border-radius:20px; touch-action:none }
      h1 { font-size:clamp(28px,6vw,48px); letter-spacing:-.04em }
      a { display:block; color:#145e62; margin-top:30px }
    </style>
    <main><strong>Field notes · ${req.url === '/notes' ? 'Details' : 'Overview'}</strong>
    <h1>Welcome, ${user}</h1>
    <article><small>TRIP 01</small><h2>Lake walk</h2>Swipe left for the next trip</article>
    <a target="_blank" href="/notes">Open trip details ↗</a></main>
    <script>
      const card = document.querySelector('article')
      let start
      card.ontouchstart = e => start = e.touches[0].clientX
      card.ontouchend = e => {
        if (start - e.changedTouches[0].clientX > 80)
          card.innerHTML = '<small>TRIP 02</small><h2>River trail</h2>Saved'
      }
    </script>`)
}

const outline = [
  { id: 'shared', title: 'Trip details keep the desktop login',
    given: 'Alex has two independent sessions and Jo uses a phone.',
    when: 'Alex opens trip details on the desktop and Jo swipes left.',
    then: 'Only the new tab shares desktop state. Jo sees River trail.' },
  { id: 'offline', title: 'The phone can work offline',
    given: 'Alex closes trip details.',
    when: 'Jo loses connectivity.',
    then: 'Alex can still reach the server.' },
  { id: 'resume', title: 'Jo returns to the same trip',
    given: 'The phone reconnects.',
    when: 'Page scripts pause and resume.',
    then: 'Jo still sees River trail and can reach the server.' },
]

async function journey(origin, { desk, phone, second }, stop) {
  await stop.plan?.([outline[0]])
  const pages = [desk, phone, second]
  await Promise.all(pages.map((page, i) => page.goto(origin + (i === 1 ? '/jo' : '/alex'))))
  const greeting = page => page.locator('h1').innerText()
  assert.deepEqual(await Promise.all(pages.map(greeting)), ['Welcome, Alex', 'Welcome, Jo', 'Welcome, Alex'])
  await desk.evaluate(() => localStorage.setItem('trip', 'lake'))
  const [details, tab] = await Promise.all([
    desk.waitForEvent('popup'), desk.context().waitForEvent('page'),
    desk.getByRole('link').click(),
  ])
  assert.equal(details, tab)
  assert.equal(await greeting(details), 'Welcome, Alex')
  const trip = page => page.evaluate(() => localStorage.getItem('trip'))
  assert.deepEqual(await Promise.all([details, phone, second].map(trip)), ['lake', null, null])
  assert.deepEqual(await phone.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [390, 844, 3])
  const session = await phone.context().newCDPSession(phone)
  const card = await phone.locator('article').boundingBox()
  for (const [type, x] of [['touchStart', 260], ['touchMove', 100], ['touchEnd']])
    await session.send('Input.dispatchTouchEvent', {
      type, touchPoints: x ? [{ x, y: card.y + 40 }] : [],
    })
  const heading = () => phone.locator('h2').innerText()
  assert.equal(await heading(), 'River trail')
  await stop({ ...outline[0], checks: [outline[0].then], next: 'Close details and disconnect Jo.' })
  await stop.plan?.([outline[1]])
  await details.close()
  const ping = page => page.evaluate(() => fetch('/ping').then(r => r.text(), () => 'offline'))
  await phone.context().setOffline(true)
  assert.deepEqual(await Promise.all(pages.map(ping)), ['online', 'offline', 'online'])
  await stop({ ...outline[1], checks: [outline[1].then], next: 'Reconnect, pause and resume phone scripts.' })
  await stop.plan?.([outline[2]])
  await phone.context().setOffline(false)
  // Visible Chromium targets can ignore Page.setWebLifecycleState('frozen').
  // Require positive confirmation that scripts paused and resumed instead.
  await session.send('Debugger.enable')
  const signal = AbortSignal.timeout(5000)
  const paused = once(session, 'Debugger.paused', { signal })
  await phone.evaluate(() => setTimeout(() => {
    window.progress = 'waiting'
    debugger
    window.progress = 'continued'
  }, 0))
  const [{ callFrames }] = await paused
  try {
    assert.equal(await ping(desk), 'online')
    const { result } = await session.send('Debugger.evaluateOnCallFrame', {
      callFrameId: callFrames[0].callFrameId, expression: 'window.progress',
    })
    assert.equal(result.value, 'waiting')
  } finally {
    const resumed = once(session, 'Debugger.resumed', { signal })
    await session.send('Debugger.resume')
    await resumed
    await session.detach()
  }
  assert.equal(await phone.evaluate(() => window.progress), 'continued')
  assert.equal(await ping(phone), 'online')
  assert.equal(await heading(), 'River trail')
  await stop({ ...outline[2], checks: [outline[2].then], next: 'Finish.' })
}

async function sessions(options = {}) {
  const name = options.browserName ?? process.env.WP_BROWSER ?? 'chromium'
  if (!['chromium', 'chrome'].includes(name))
    throw Error('The sessions demo uses Chromium CDP. Use examples/pair.cjs for Firefox or WebKit.')
  const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }))
  const server = http.createServer(serve)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const run = journey.bind(null, 'http://127.0.0.1:' + server.address().port)
  try {
    if (options.live || process.env.WP_LIVE === '1') {
      const output = options.output ?? path.join(
        await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sessions-')),
        'evidence',
      )
      console.log('Evidence directory', output)
      const owned = options.profile ? null : await fs.mkdtemp(path.join(os.tmpdir(), 'sessions-profile-'))
      const profile = owned ? path.join(owned, 'profile') : options.profile
      try {
        return await review({
          chromium, scenario: 'trips', roles, contextOptions, outline, source: __filename,
          output, ...options, profile,
        }, run)
      } finally {
        if (owned) await fs.rm(owned, { recursive: true, force: true })
      }
    }
    if (process.env.WP_DESKTOP) throw Error('Use --live for this example')
    const browser = await chromium.launch({ args: ['--use-mock-keychain'] })
    try {
      const pages = {}
      for (const { id } of roles) {
        const context = await browser.newContext(contextOptions[id])
        pages[id] = await context.newPage()
      }
      await run(pages, async () => {})
    } finally {
      await browser.close()
    }
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
module.exports = { sessions }

if (require.main === module) sessions().catch(error => {
  console.error(error)
  process.exitCode = 1
})
