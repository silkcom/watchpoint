const { spawn } = require('node:child_process')
const { once } = require('node:events')
const net = require('node:net')
const path = require('node:path')
const { createInterface } = require('node:readline')
const { setTimeout: delay } = require('node:timers/promises')

// Page.screenshot adds a CSS-pixel clip which pads zoomed CEF panes in black.
async function capturePane(page) {
  if (!page || page.isClosed?.()) throw Error('Closed page')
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

async function openPort() {
  const listener = net.createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))
  return port
}

async function openEmbedded({ desktop, chromium, profile, names, planNotes, initial,
  planFile, previous, identity }) {
  const port = await openPort()
  const endpoint = 'http://127.0.0.1:' + port
  const app = spawn(desktop, [], {
    env: {
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      WP_PROFILE: path.resolve(profile),
      WP_ROLES: names.join('\n'),
      WP_PORT: String(port),
      WP_PLAN_NOTES: planNotes,
      WP_OUTLINE: initial.length ? planFile : undefined,
      WP_PRIOR: previous?.directory,
      WP_PANEL: '1',
      ...(process.env.WP_VERIFY === '1' ? { WP_VERIFY: '1' } : {}),
      ...(process.env.WP_ZOOM ? { WP_ZOOM: process.env.WP_ZOOM } : {}),
    },
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const ended = once(app, 'close').catch(() => [null])
  app.stdin.on('error', () => app.stdout.destroy())
  const lines = createInterface({ input: app.stdout })[Symbol.asyncIterator]()
  let browser
  try {
    for (let i = 0; i < 100; i++) {
      if (!app.pid || app.exitCode !== null || app.signalCode)
        throw Error('Desktop exited before attachment')
      const targets = await fetch(endpoint + '/json/list')
        .then((r) => r.json())
        .catch(() => [])
      if (
        targets.filter((t) => t.type === 'page').length ===
        identity.pages.length
      )
        break
      await delay(100)
    }
    browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 })
    const panes = browser.contexts().flatMap((c) => c.pages())
    const pages = {}
    for (const [index, role] of identity.pages.entries()) {
      const slot = 'role' + index
      pages[role] = panes.find((p) => p.url() === 'about:blank#' + slot)
      if (!pages[role]) throw Error('Missing ' + role + ' pane')
    }
    function captures(selected) {
      if (selected.some(i => !Number.isInteger(i) || i < 0 || i >= identity.pages.length))
        throw Error('Unsupported capture selection')
      return identity.pages
        .filter((_, index) => selected.includes(index))
        .map(role => ({ role, capture: () => capturePane(pages[role]) }))
    }
    return { pages, send, check, close, captures }
  } catch (error) {
    await close(true)
    throw error
  }

  function check() {
    if (
      app.exitCode !== null ||
      app.signalCode ||
      app.stdout.readableEnded ||
      browser.isConnected?.() === false
    )
      throw Error('Review interrupted')
  }

  async function close(failed) {
    await browser?.close().catch(() => {})
    app.stdin.end()
    const result = await Promise.race([
      ended,
      delay(14000, null, { ref: false }),
    ])
    if (!result) {
      app.kill('SIGKILL')
      await ended
    }
    if (!failed && (!result || result[0] !== 0))
      throw Error('Watchpoint did not exit cleanly')
  }

  async function send(event, choices, onDraft) {
    const { type, sequence, previous } = event
    const line = JSON.stringify(event) + '\n'
    if (Buffer.byteLength(line) > 65536) throw Error('Checkpoint too large')
    app.stdin.write(line)
    let result
    while (true) {
      const reply = await lines.next()
      if (reply.done) throw Error('Review interrupted')
      result = JSON.parse(reply.value)
      if (
        result?.version === 1 &&
        typeof result.run === 'string' &&
        (result.run !== identity.run || result.sequence < sequence)
      )
        continue
      if (
        (type === 'progress' || type === 'running') &&
        result?.type === 'ack' &&
        result.version === 1 &&
        result.run === identity.run &&
        result.sequence === sequence
      )
        return result
      if (
        type === 'progress' ||
        result?.version !== 1 ||
        (result.type !== 'draft' && !choices.includes(result.type)) ||
        (result.broken !== undefined &&
          (typeof result.broken !== 'boolean' ||
            (result.broken && !previous))) ||
        typeof result.note !== 'string' ||
        !Array.isArray(result.selected)
      )
        throw Error('Unsupported desktop command')
      if (result.run !== identity.run || result.sequence !== sequence)
        throw Error('Unexpected desktop sequence')
      if (result.type !== 'draft') break
      await onDraft(result.note)
    }
    return result
  }
}

module.exports = { openEmbedded }
