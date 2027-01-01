async function bindBrowser(browser) {
  const { endpoint } = await browser.bind('Watchpoint', { host: '127.0.0.1', port: 0 })
  return endpoint
}

function observeBrowser(browser, { onPage, onClose, onRename, onError = console.error } = {}) {
  const contexts = new Map()
  let nextContext = 0
  let nextPage = 0

  async function notify(callback, record) {
    try {
      await callback?.(record)
    } catch (error) {
      await onError(error)
    }
  }

  function attach(context) {
    if (contexts.has(context) || context.isClosed()) return
    const index = ++nextContext
    const pages = new Map()
    const participant = { name: 'Participant ' + index, pages, detach }
    let number = 0

    function add(page) {
      if (pages.has(page) || page.isClosed()) return
      const record = Object.freeze({
        id: 'p' + ++nextPage,
        participant: 'c' + index,
        get name() { return participant.name },
        number: ++number,
        page,
      })
      function close() {
        pages.delete(page)
        notify(onClose, record).catch(console.error)
      }
      pages.set(page, { record, close })
      page.once('close', close)
      notify(onPage, record).catch(console.error)
    }

    function detach() {
      contexts.delete(context)
      context.off('page', add)
      context.off('close', detach)
      for (const [page, entry] of pages) page.off('close', entry.close)
    }

    contexts.set(context, participant)
    context.once('close', detach)
    context.on('page', add)
    context.pages().forEach(add)
  }

  browser.on('context', attach)
  browser.contexts().forEach(attach)
  return {
    name(context, label) {
      const participant = contexts.get(context)
      if (!participant || participant.name === label) return
      participant.name = label
      for (const { record } of participant.pages.values()) notify(onRename, record).catch(console.error)
    },
    dispose() {
      browser.off('context', attach)
      for (const entry of contexts.values()) entry.detach()
    },
  }
}

module.exports = { bindBrowser, observeBrowser }
