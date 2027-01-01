const { observeBrowser } = require('./observe.cjs')
const { streamSurface, dispatchInput, mountSurface } = require('./surface.cjs')

const { browserTarget } = require('./browser.cjs')

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<title>Watchpoint</title>
<style>
  :root { color-scheme:dark; accent-color:#75c4ff; background:#101114; color:#f2f3f5; font:13px system-ui,sans-serif }
  body { margin:0; height:100vh; display:flex; flex-direction:column }
  #brand, #gallery .bar { display:flex; align-items:center; gap:10px }
  #brand { min-height:26px; padding:10px 18px; font-size:15px; font-weight:650; border-bottom:1px solid #33353a }
  #brand svg { color:#88cbff }
  #arrival { cursor:pointer; color:#101114; background:#88cbff; border:0; font:600 12px/16px system-ui; padding:5px 10px; border-radius:6px }
  #status { margin-left:auto; font-size:12px; font-weight:500; color:#b9bec7 }
  #status::before { content:""; display:inline-block; margin-right:8px; background:#6adcb0; border-radius:50%; width:7px; height:7px }
  #gallery { flex:1; min-height:0; padding:12px; display:grid; gap:12px; overflow:auto; grid-auto-rows:minmax(160px,1fr) }
  #gallery:empty::before { content:"Pages will appear here when the test opens them."; place-self:center; color:#a6acb7 }
  #gallery article { display:flex; flex-direction:column; background:#090a0c; min-width:0; border:1px solid #35383f; border-radius:10px; overflow:hidden }
  #gallery article:focus-within { border-color:#7dc9ff }
  #gallery:has(.focused) article:not(.focused) { display:none }
  #gallery .bar { padding:7px 10px 7px 14px; background:#202227 }
  #gallery .session, #gallery .page { font-size:12px; color:#b0b5be; white-space:nowrap }
  #gallery .badge { color:#88cbff; font-weight:600 }
  #gallery .name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:600 }
  #gallery button { cursor:pointer; margin-left:auto; border:1px solid #444851; border-radius:6px; background:#30343b; color:inherit; font:500 12px system-ui; padding:4px 10px }
  #gallery button:hover { background:#434955 }
  #gallery canvas { width:100%; height:0; flex:1; min-height:0 }
  body:not(.review) #gallery input { display:none }
  #panel { flex:none }
</style>
<body>
<header id="brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>Watchpoint <button id="arrival" hidden></button><span id="status" role="status">Waiting for pages</span></header>
<main id="gallery"></main>
<section id="panel"></section>
<template>
  <article>
    <div class="bar">
      <input type="checkbox" aria-label="Include in feedback">
      <strong class="name"></strong>
      <span class="session"></span>
      <span class="page"></span>
      <span class="badge" hidden>New</span>
      <button type="button">Focus</button>
    </div>
    <canvas></canvas>
  </article>
</template>`

function install(mount) {
  const gallery = document.querySelector('#gallery')
  const status = document.querySelector('#status')
  const tiles = new Map()
  const arrival = document.querySelector('#arrival')
  const pending = new Set()
  function updateArrival() {
    arrival.hidden = !pending.size
    arrival.textContent = 'Show new page (' + pending.size + ')'
  }
  function setName(article, name) {
    const number = article.dataset.participant.slice(1)
    article.querySelector('.name').textContent = name
    const session = article.querySelector('.session')
    session.textContent = '#' + number
    session.hidden = name === 'Participant ' + number
  }
  function focusPage(article) {
    const current = gallery.querySelector('.focused')
    if (current) {
      current.classList.remove('focused')
      current.querySelector('button').textContent = 'Focus'
    }
    if (article) {
      article.classList.add('focused')
      article.querySelector('button').textContent = 'Gallery'
    }
    layout()
  }
  arrival.onclick = () => {
    const [next] = pending
    if (gallery.querySelector('.focused')) focusPage(next)
    const target = next.querySelector('canvas') || next.querySelector('button')
    target.focus()
    next.scrollIntoView({ block: 'nearest' })
  }
  function layout() {
    const count = gallery.querySelector('.focused') ? 1 : tiles.size
    const columns = Math.max(
      1,
      Math.min(
        Math.floor(gallery.clientWidth / 320),
        Math.ceil(Math.sqrt(count)),
      ),
    )
    gallery.style.gridTemplateColumns = 'repeat(' + columns + ',minmax(0,1fr))'
    status.textContent = tiles.size
      ? tiles.size + (tiles.size === 1 ? ' page' : ' pages')
      : 'Waiting for pages'
  }
  new ResizeObserver(layout).observe(gallery)
  window.galleryUI = {
    add({ id, name, participant, number, fresh }) {
      const article = document
        .querySelector('template')
        .content.firstElementChild.cloneNode(true)
      article.dataset.id = id
      article.dataset.participant = participant
      setName(article, name)
      article.querySelector('.page').textContent = 'Page ' + number
      article.style.order = Number(participant.slice(1))
      const button = article.querySelector('button')
      button.onclick = () => {
        focusPage(article.classList.contains('focused') ? null : article)
      }
      if (fresh) {
        const badge = article.querySelector('.badge')
        badge.hidden = false
        pending.add(article)
        updateArrival()
        function seen() {
          badge.hidden = true
          if (pending.delete(article)) updateArrival()
        }
        article.addEventListener('focusin', seen, { once: true })
        article.addEventListener('click', seen, { once: true })
      }
      gallery.append(article)
      const draw = mount(article.querySelector('canvas'), event =>
        window.surfaceInput(id, event),
      )
      tiles.set(id, { article, draw })
      layout()
    },
    rename({ id, name }) {
      const tile = tiles.get(id)
      if (tile) setName(tile.article, name)
    },
    async frame({ id, frame }) {
      const tile = tiles.get(id)
      if (!tile) return false
      await tile.draw(frame)
      return tile.article.isConnected
    },
    unavailable(id) {
      const article = tiles.get(id)?.article
      if (!article) return
      const alert = document.createElement('p')
      alert.setAttribute('role', 'alert')
      alert.textContent = 'Live stream unavailable'
      article.querySelector('canvas')?.replaceWith(alert)
    },
    remove(id) {
      if (pending.delete(tiles.get(id)?.article)) updateArrival()
      tiles.get(id)?.article.remove()
      tiles.delete(id)
      layout()
    },
  }
}

async function openGallery({
  browser, chromium, headless = false, selection = browserTarget(browser.browserType?.().name()),
}) {
  // Older Playwright versions silently ignore the browser context event.
  if (typeof browser.bind !== 'function')
    throw Error('Live review needs Playwright with browser.bind (tested on 1.66.1)')
  const viewer = await chromium.launch({
    headless,
    args: ['--use-mock-keychain'],
  })
  try {
    const view = await viewer.newPage({
      viewport: headless ? { width: 1280, height: 800 } : null,
    })
    await view.route('**/*', route => route.abort())
    await view.setContent(html)
    await view.evaluate(({ label, engine }) => {
      const badge = document.createElement('span')
      badge.textContent = label
      badge.style.cssText = 'color:#88cbff;font-size:13px'
      if (engine !== 'chromium') badge.title = 'Touch input supports taps only'
      document.querySelector('#arrival').before(badge)
      document.title = 'Watchpoint · ' + label
    }, { label: selection.label, engine: selection.engine })
    await view.evaluate(`(${install})(${mountSurface})`)
    return await connect(browser, viewer, view)
  } catch (error) {
    await viewer.close()
    throw error
  }
}

async function connect(browser, viewer, view) {
  const records = new Map()
  const streams = new Map()
  let framesShown = 0
  let closing = false
  let viewerError
  view.once('crash', () => {
    viewerError = Error('Viewer crashed')
  })
  await view.exposeFunction('surfaceInput', (id, event) => {
    const stream = streams.get(id)
    if (!stream || stream.error || closing) return
    stream.input = stream.input
      .then(() => dispatchInput(stream.page, event))
      .catch(stream.fail)
    return stream.input
  })
  let attaching = true
  const observer = observeBrowser(browser, {
    onError(error) {
      viewerError = error
    },
    async onPage(record) {
      const { id, page, name, participant, number } = record
      const stream = {
        page,
        input: Promise.resolve(),
        shown: false,
        fail(error) {
          if (closing || page.isClosed() || stream.error) return
          stream.error = error
          view
            .evaluate(id => window.galleryUI.unavailable(id), id)
            .catch(() => {})
        },
      }
      records.set(id, record)
      streams.set(id, stream)
      // A test can crash its page before screencast startup has finished.
      const onCrash = () => stream.fail(Error('Surface page crashed'))
      page.once('crash', onCrash)
      try {
        await view.evaluate(data => window.galleryUI.add(data), {
          id,
          name,
          participant,
          number,
          fresh: !attaching,
        })
        if (page.isClosed() || closing || stream.error) return
        stream.stop = await streamSurface(
          page,
          async frame => {
            const shown = await view.evaluate(
              data => window.galleryUI.frame(data),
              { id, frame },
            )
            if (shown && !stream.shown) {
              stream.shown = true
              framesShown++
            }
          },
          stream.fail,
        )
        if (closing || stream.error) await stream.stop()
      } catch (error) {
        stream.fail(error)
      } finally {
        page.off('crash', onCrash)
      }
    },
    onRename({ id, name }) {
      return view.evaluate(data => window.galleryUI.rename(data), { id, name })
    },
    onClose({ id }) {
      records.delete(id)
      streams.delete(id)
      return view.evaluate(id => window.galleryUI.remove(id), id)
    },
  })
  attaching = false
  return {
    view,
    records,
    name: observer.name,
    get framesShown() {
      return framesShown
    },
    async ready({ flushInput = false, allowUnavailable = false } = {}) {
      // A reviewer can click Finished while earlier keystrokes are still in flight.
      // Snapshot only input submitted before the decision. Closed pages drop out.
      const pending = new Set()
      if (flushInput) {
        for (const stream of streams.values()) {
          pending.add(stream)
          stream.input.then(() => pending.delete(stream))
        }
      }
      const deadline = Date.now() + 8000
      for (;;) {
        if (closing || view.isClosed()) throw Error('Viewer closed')
        if (viewerError) throw viewerError
        let waiting
        for (const stream of streams.values()) {
          if (stream.page.isClosed()) continue
          if (stream.error) {
            if (allowUnavailable) continue
            throw stream.error
          }
          if (!stream.shown || pending.has(stream)) waiting = stream
        }
        if (!waiting) return
        if (Date.now() >= deadline) {
          const error = Error(pending.has(waiting)
            ? 'Timed out forwarding reviewer input'
            : 'Timed out waiting for a live frame')
          waiting.fail(error)
          if (allowUnavailable) continue
          throw error
        }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
    },
    async close() {
      closing = true
      observer.dispose()
      await Promise.allSettled([...streams.values()].map(s => s.stop?.()))
      await viewer.close()
    },
  }
}
module.exports = { openGallery }
