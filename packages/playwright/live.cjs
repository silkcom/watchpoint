const { openGallery } = require('./gallery.cjs')

async function openLive({
  chromium, browser: supplied, attach, contextOptions, viewerHeadless, onViewer,
  ids, names, planNotes, initial, previous,
}) {
  if (chromium.name() !== 'chromium' ||
      (supplied && supplied.browserType().name() !== 'chromium'))
    throw Error('Live review requires Playwright Chromium')
  if (attach && !supplied) throw Error('attach requires a browser')
  if (!contextOptions || typeof contextOptions !== 'object' ||
      Array.isArray(contextOptions) ||
      Object.keys(contextOptions).some(id => attach || !ids.includes(id)))
    throw Error('contextOptions must match managed role IDs')

  const { createPanel } = require('./live-panel.cjs')
  const browser = supplied ?? await chromium.launch({ args: ['--use-mock-keychain'] })
  const owned = []
  let gallery, panel
  async function close(failed) {
    let problem
    for (const resource of [panel, gallery, ...owned, supplied ? null : browser]) {
      try {
        await resource?.close()
      } catch (error) {
        problem ??= error
      }
    }
    if (problem && !failed) throw problem
  }
  async function check() {
    if (!browser.isConnected() || gallery.view.isClosed())
      throw Error('Review interrupted')
    await gallery.ready()
  }
  try {
    gallery = await openGallery({ browser, chromium, headless: viewerHeadless })
    panel = await createPanel({
      browser, view: gallery.view, planNotes, initial, previousDirectory: previous?.directory,
    })
    const pages = {}
    if (!attach) {
      for (const [i, id] of ids.entries()) {
        const context = await browser.newContext(
          Object.hasOwn(contextOptions, id) ? contextOptions[id] : {},
        )
        owned.push(context)
        gallery.name(context, names[i])
        pages[id] = await context.newPage()
      }
    }
    await onViewer?.(gallery.view)
    return {
      pages, browser, name: gallery.name, records: gallery.records, check, close,
      async send(event, choices, onDraft) {
        await check()
        const result = await panel.send(event, choices, onDraft)
        if (result.type !== 'ack') await gallery.ready({ flushInput: true })
        return result
      },
    }
  } catch (error) {
    await close(true)
    throw error
  }
}

module.exports = { openLive }
