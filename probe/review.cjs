const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const net = require('node:net')
const path = require('node:path')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')

async function openPort() {
  const listener = net.createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))
  return port
}

// Page.screenshot adds a CSS-pixel clip which pads zoomed CEF panes in black.
async function capturePane(page) {
  const session = await page.context().newCDPSession(page)
  try {
    const { data } = await session.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    })
    return Buffer.from(data, 'base64')
  } finally {
    await session.detach()
  }
}

// First milestone only: two pre-existing tabs and a trusted local test host.
async function review({ chromium, output, profile }, run) {
  await fs.mkdir(output, { mode: 0o700 })
  await fs.mkdir(profile, { mode: 0o700 })
  const port = await openPort()
  const endpoint = 'http://127.0.0.1:' + port
  const app = spawn(
    path.join(__dirname, 'build/Watchpoint.app/Contents/MacOS/Watchpoint'),
    [],
    {
      env: {
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
        WP_PROFILE: profile,
        WP_PORT: String(port),
        WP_PANEL: '1',
        ...(process.env.WP_VERIFY === '1' ? { WP_VERIFY: '1' } : {}),
        ...(process.env.WP_ZOOM ? { WP_ZOOM: process.env.WP_ZOOM } : {}),
      },
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  )
  const ended = once(app, 'exit')
  const lines = createInterface({ input: app.stdout })[Symbol.asyncIterator]()
  let browser,
    failed = false
  try {
    for (let i = 0; i < 100; i++) {
      if (app.exitCode !== null || app.signalCode)
        throw Error('Desktop exited before attachment')
      const targets = await fetch(endpoint + '/json/list')
        .then((r) => r.json())
        .catch(() => [])
      if (targets.filter((t) => t.type === 'page').length === 2) break
      await delay(100)
    }
    browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 })
    const panes = browser.contexts().flatMap((c) => c.pages())
    const pages = {}
    for (const role of ['author', 'reader']) {
      pages[role] = panes.find((p) => p.url() === 'about:blank#' + role)
      if (!pages[role]) throw Error('Missing ' + role + ' pane')
    }
    const file = path.join(output, 'review.md')
    await fs.writeFile(file, '# Watchpoint review\n', { mode: 0o600 })
    const seen = new Set()
    async function stop({ id, title, checks, next }) {
      if (!/^[\w.-]+$/.test(id) || seen.has(id))
        throw Error('Invalid or duplicate checkpoint')
      seen.add(id)
      app.stdin.write(JSON.stringify({ title, checks, next }) + '\n')
      const reply = await lines.next()
      if (reply.done) throw Error('Review interrupted')
      const result = JSON.parse(reply.value)
      let text =
        '\n## ' +
        id +
        ' — ' +
        title +
        '\n\n' +
        checks.map((s) => '- ' + s).join('\n') +
        '\n'
      if (result.note)
        text += '\n    ' + result.note.replaceAll('\n', '\n    ') + '\n'
      for (const role of Object.keys(pages)) {
        if (result[role] !== true) continue
        const name = id + '-' + role + '.png'
        await fs.writeFile(
          path.join(output, name),
          await capturePane(pages[role]),
          { mode: 0o600 },
        )
        text += '\n![' + role + '](' + name + ')\n'
      }
      await fs.appendFile(file, text)
    }
    await run(pages, stop)
  } catch (error) {
    failed = true
    throw error
  } finally {
    await browser?.close().catch(() => {})
    app.stdin.end()
    const result = await Promise.race([
      ended,
      delay(14000, null, { ref: false }),
    ])
    if (!result) app.kill()
    if (!failed && (!result || result[0] !== 0))
      throw Error('Watchpoint did not exit cleanly')
  }
}
module.exports = { review }
