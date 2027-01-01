const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { bindBrowser } = require('./observe.cjs')
const { openGallery } = require('./gallery.cjs')

// Observation only. The host runner retains ownership of test lifecycle and exit status.
async function watch(command, args) {
  const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }))
  if (process.env.PW_TEST_CONNECT_WS_ENDPOINT)
    throw Error('Watchpoint cannot replace an existing Playwright connection')
  console.error('Watchpoint: watching Playwright Test Chromium fixtures. Using a local Chromium launch, not project launchOptions.')
  const browser = await chromium.launch({ args: ['--use-mock-keychain'] })
  let gallery, child, interrupted = false
  function cancel() {
    interrupted = true
    if (child && child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
  }
  try {
    if (typeof browser.bind !== 'function')
      throw Error('Watchpoint needs Playwright with browser.bind (tested on 1.66.1)')
    const endpoint = await bindBrowser(browser)
    gallery = await openGallery({ browser, chromium })
    gallery.view.once('close', cancel)
    process.once('SIGINT', cancel)
    process.once('SIGTERM', cancel)
    child = spawn(command, args, {
      stdio: 'inherit',
      env: {
        ...process.env,
        PW_TEST_CONNECT_WS_ENDPOINT: endpoint,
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
    process.off('SIGINT', cancel)
    process.off('SIGTERM', cancel)
    gallery?.view.off('close', cancel)
    await gallery?.close().catch(() => {})
    await browser.close()
  }
}

module.exports = { watch }
