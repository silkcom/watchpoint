const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { bindBrowser } = require('./observe.cjs')
const { openGallery } = require('./gallery.cjs')

// A bound Chromium browser accepts clients claiming to be Firefox or WebKit.
// Check the Playwright Test handshake before redirecting to its private socket.
async function chromiumOnly(endpoint) {
  const target = new URL(endpoint)
  const server = require('node:http').createServer((req, res) => {
    if (req.url !== target.pathname || req.headers.upgrade !== 'websocket')
      return res.writeHead(404).end()
    if (req.headers['x-playwright-browser'] !== 'chromium') {
      console.error('Watchpoint --watch requires Chromium. Select a Chromium project.')
      return res.writeHead(400).end()
    }
    let launch
    try {
      launch = JSON.parse(req.headers['x-playwright-launch-options'] || '{}')
    } catch {
      return res.writeHead(400).end()
    }
    if (launch?.channel || launch?.executablePath) {
      console.error('Watchpoint --watch cannot preserve a custom browser channel or executable. Use live review with the existing browser fixture.')
      return res.writeHead(400).end()
    }
    res.writeHead(307, { Location: endpoint }).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  target.port = server.address().port
  return { endpoint: target.href, close: () => server.close() }
}

// Observation only. The host runner retains ownership of test lifecycle and exit status.
async function watch(command, args) {
  const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }))
  if (process.env.PW_TEST_CONNECT_WS_ENDPOINT)
    throw Error('Watchpoint cannot replace an existing Playwright connection')
  console.error('Watchpoint: watching Playwright Test Chromium fixtures. Using a local Chromium launch, not project launchOptions.')
  const browser = await chromium.launch({ args: ['--use-mock-keychain'] })
  let gate, gallery, child, interrupted = false
  function cancel() {
    interrupted = true
    if (child && child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
  }
  try {
    if (typeof browser.bind !== 'function')
      throw Error('Watchpoint needs Playwright with browser.bind (tested on 1.66.1)')
    gate = await chromiumOnly(await bindBrowser(browser))
    gallery = await openGallery({ browser, chromium })
    gallery.view.once('close', cancel)
    process.once('SIGINT', cancel)
    process.once('SIGTERM', cancel)
    child = spawn(command, args, {
      stdio: 'inherit',
      env: {
        ...process.env,
        PW_TEST_CONNECT_WS_ENDPOINT: gate.endpoint,
        WP_DESKTOP: undefined,
        WP_LIVE: undefined,
        WP_REVIEW_SESSION: undefined,
        WP_HEADLESS: undefined,
      },
    })
    const [code, signal] = await once(child, 'exit')
    if (interrupted || signal) throw Error('Live observation interrupted')
    if (code) return code
    await gallery.ready()
    if (!gallery.framesShown) throw Error('No live pages were displayed. Check Playwright version, browser fixture and test selection.')
    console.error('Watchpoint observed ' + gallery.framesShown + ' page(s)')
    return 0
  } finally {
    gate?.close()
    process.off('SIGINT', cancel)
    process.off('SIGTERM', cancel)
    gallery?.view.off('close', cancel)
    await gallery?.close().catch(() => {})
    await browser.close()
  }
}

module.exports = { watch }
