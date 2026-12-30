const { randomUUID } = require('node:crypto')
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

async function review(
  {
    chromium,
    output,
    profile,
    desktop = process.env.WP_DESKTOP,
    scenario = 'default',
    variant = 'default',
    attempt = 1,
    roles = ['author', 'reader'],
  },
  run,
) {
  if (!desktop || !path.isAbsolute(desktop))
    throw Error('Launch through Watchpoint')
  if (
    !Array.isArray(roles) ||
    !roles.length ||
    new Set(roles).size !== roles.length ||
    roles.some(
      (role) => typeof role !== 'string' || !/^[a-zA-Z][\w-]{0,9}$/.test(role),
    )
  )
    throw Error('Expected distinct role IDs')
  if (
    ![scenario, variant].every((id) => typeof id === 'string' && id.length) ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1
  )
    throw Error('Invalid scenario identity')
  const identity = {
    version: 1,
    type: 'checkpoint',
    run: randomUUID(),
    scenario,
    variant,
    attempt,
    pages: [...roles],
  }
  await fs.mkdir(output, { mode: 0o700 })
  await fs.mkdir(profile, { mode: 0o700 })
  const port = await openPort()
  const endpoint = 'http://127.0.0.1:' + port
  const app = spawn(desktop, [], {
    env: {
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      WP_PROFILE: path.resolve(profile),
      WP_ROLES: identity.pages.join(','),
      WP_LEFT: identity.pages[0],
      WP_RIGHT: identity.pages[1],
      WP_PORT: String(port),
      WP_PANEL: '1',
      ...(process.env.WP_VERIFY === '1' ? { WP_VERIFY: '1' } : {}),
      ...(process.env.WP_ZOOM ? { WP_ZOOM: process.env.WP_ZOOM } : {}),
    },
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const ended = once(app, 'close').catch(() => [null])
  app.stdin.on('error', () => app.stdout.destroy())
  const lines = createInterface({ input: app.stdout })[Symbol.asyncIterator]()
  let browser,
    failed = false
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
      const slot = ['author', 'reader'][index] ?? 'role' + index
      pages[role] = panes.find((p) => p.url() === 'about:blank#' + slot)
      if (!pages[role]) throw Error('Missing ' + role + ' pane')
    }
    const file = path.join(output, 'review.md')
    await fs.writeFile(file, '# Watchpoint review\n', { mode: 0o600 })
    const seen = new Set()
    async function stop({ id, title, checks, next }) {
      if (!/^[\w.-]+$/.test(id) || seen.has(id))
        throw Error('Invalid or duplicate checkpoint')
      seen.add(id)
      const sequence = seen.size
      const line =
        JSON.stringify({ ...identity, sequence, id, title, checks, next }) +
        '\n'
      if (Buffer.byteLength(line) > 65536) throw Error('Checkpoint too large')
      app.stdin.write(line)
      let result
      do {
        const reply = await lines.next()
        if (reply.done) throw Error('Review interrupted')
        result = JSON.parse(reply.value)
        if (
          result?.version !== 1 ||
          result.type !== 'next' ||
          typeof result.note !== 'string' ||
          typeof result.left !== 'boolean' ||
          typeof result.right !== 'boolean'
        )
          throw Error('Unsupported desktop command')
      } while (result.run !== identity.run || result.sequence !== sequence)
      const selected =
        result.selected ??
        [0, 1].filter((i) => (i ? result.right : result.left))
      if (
        !Array.isArray(selected) ||
        selected.some(
          (i) => !Number.isInteger(i) || i < 0 || i >= identity.pages.length,
        )
      )
        throw Error('Unsupported capture selection')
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
      for (const [index, role] of identity.pages.entries()) {
        if (!selected.includes(index)) continue
        if (pages[role].isClosed?.())
          throw Error('Closed capture target: ' + role)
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
