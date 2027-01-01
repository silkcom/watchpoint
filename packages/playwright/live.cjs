async function openLive({
  chromium, playwright, selection, browser: supplied, attach, contextOptions, viewerHeadless, onViewer,
  ids, names, planNotes, description, outline, previous,
}) {
  if (chromium?.name() !== 'chromium')
    throw Error('The Watchpoint viewer requires Playwright Chromium')
  if (attach && !supplied) throw Error('attach requires a browser')
  if (!contextOptions || typeof contextOptions !== 'object' ||
      Array.isArray(contextOptions) ||
      Object.keys(contextOptions).some(id => attach || !ids.includes(id)))
    throw Error('contextOptions must match managed role IDs')

  const { openGallery } = require('./gallery.cjs')
  const { createPanel } = require('./live-panel.cjs')
  const browser = supplied ?? await selection.launch(playwright ??
    (selection.engine === 'chromium' ? { chromium } :
      require(require.resolve('playwright', { paths: [process.cwd()] }))))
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
  async function check(options) {
    if (!browser.isConnected() || gallery.view.isClosed())
      throw Error('Review interrupted')
    await gallery.ready(options)
  }
  try {
    gallery = await openGallery({ browser, chromium, selection, headless: viewerHeadless })
    panel = await createPanel({
      browser, view: gallery.view, planNotes, description, outline, previousDirectory: previous?.directory,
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
      pages, browser, name: gallery.name, check, close,
      captures(selected) {
        return selected.map(role => {
          if (typeof role !== 'string' || !/^p[1-9]\d*$/.test(role))
            throw Error('Unsupported capture selection')
          const record = gallery.records.get(role)
          const closed = () => !record || record.page.isClosed()
          return {
            role, record, closed,
            capture() {
              if (closed()) throw Error('Closed page')
              return record.page.screenshot({ type: 'png', timeout: 8000 })
            },
          }
        })
      },
      async send(event, choices, onDraft) {
        const allowUnavailable = ['failure', 'recovery'].includes(event.type)
        await check({ allowUnavailable })
        const result = await panel.send(event, choices, onDraft)
        if (result.type !== 'ack') await check({ flushInput: true, allowUnavailable })
        return result
      },
    }
  } catch (error) {
    await close(true)
    throw error
  }
}

module.exports = { openLive }
