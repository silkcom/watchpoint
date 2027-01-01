const fs = require('node:fs/promises')
const { readPreviousImage } = require('./previous.cjs')

// Runs only in the separate Watchpoint viewer. Treat every scenario string as text.
function installPanel() {
  const panel = document.querySelector('#panel')
  function add(parent, tag, text, className) {
    const item = document.createElement(tag)
    if (text) item.textContent = text
    if (className) item.className = className
    parent.append(item)
    return item
  }

  const notes = new Map()
  function outline(parent, rows, update) {
    for (const row of rows) {
      const step = add(parent, 'div', '', 'step')
      add(step, 'strong', row.title)
      for (const field of ['given', 'when', 'then']) {
        if (row[field]) add(step, 'p', field.toUpperCase() + ' · ' + row[field])
      }
      const note = add(step, 'textarea')
      note.setAttribute('aria-label', 'Plan note for ' + row.title)
      note.placeholder = 'Add a plan note…'
      note.rows = 1
      note.oninput = () => {
        if (note.value.trim()) notes.set(row.key, note.value)
        else notes.delete(row.key)
        update()
        window.saveReview([...notes])
      }
    }
  }

  let pause = false
  function playback(parent) {
    const button = add(parent, 'button')
    const update = () => {
      button.textContent = pause ? 'Cancel pause' : 'Pause at next'
      button.setAttribute('aria-pressed', String(pause))
    }
    button.onclick = () => {
      pause = !pause
      update()
    }
    update()
  }

  window.showReview = ({ event, choices, images }) => {
    panel.replaceChildren()
    const detail = add(panel, 'div', '', 'detail')
    add(detail, 'small', event.scenario + '  /  ' + event.variant)
    add(detail, 'h2', event.title)
    for (const check of event.checks) add(detail, 'p', check, /^FAIL /.test(check) ? 'fail' : '')
    if (event.next) add(detail, 'p', 'Next · ' + event.next, 'next')
    const actions = add(panel, 'div', '', 'actions')
    if (event.type === 'progress' || (event.type === 'running' && !pause)) {
      playback(actions)
      return { type: 'ack' }
    }
    pause = false
    let feedback, broken
    if (event.previous) {
      add(detail, 'p', 'Previous note · ' + event.previous.note)
      if (event.previous.fix) add(detail, 'p', 'Supplied fix · ' + event.previous.fix)
      for (const { name, data } of images) {
        const figure = add(detail, 'figure')
        add(figure, 'figcaption', 'Previous capture · ' + name)
        const image = add(figure, 'img')
        image.alt = name
        image.src = 'data:image/png;base64,' + data
      }
      const label = add(actions, 'label', 'Still broken')
      broken = add(label, 'input')
      broken.type = 'checkbox'
    }
    const requests = []
    function update() {
      for (const button of requests) button.disabled = !notes.size
    }
    if (event.outline) {
      outline(detail, event.outline, update)
    } else if (event.type !== 'approval') {
      feedback = add(actions, 'textarea')
      feedback.placeholder = 'Add feedback…'
      feedback.setAttribute('aria-label', 'Feedback')
      feedback.oninput = () => window.saveReview(feedback.value)
    }
    const gallery = document.querySelector('#gallery')
    const selected = new Set()
    const closures = new MutationObserver(changes => {
      for (const change of changes) {
        for (const tile of change.removedNodes) {
          const id = tile.dataset?.id
          if (selected.has(id)) add(actions, 'p', id + ' closed before capture.', 'fail')
        }
      }
    })
    if (feedback) {
      closures.observe(gallery, { childList: true })
      document.body.classList.add('review')
      add(actions, 'p', 'Check pages above to include screenshots.', 'next')
      gallery.onchange = ({ target }) => {
        const id = target.closest('[data-id]').dataset.id
        if (target.checked) selected.add(id)
        else selected.delete(id)
      }
    }
    const buttons = add(actions, 'div', '', 'buttons')
    const labels = {
      next: event.outline ? 'Start' : 'Next', request: 'Request fixes', fixNow: 'Fix now',
      approve: 'Approve', later: 'Later',
      continue: 'Continue', skip: 'Skip test', end: 'End run', finished: 'Finished',
    }
    return new Promise(resolve => {
      for (const type of choices) {
        if (event.outline && type === 'continue') continue
        const button = add(buttons, 'button', labels[type])
        if (type === 'fixNow' || type === 'request') requests.push(button)
        button.onclick = () => {
          if (event.outline) window.saveReview([...notes])
          document.body.classList.remove('review')
          closures.disconnect()
          gallery.onchange = null
          for (const box of gallery.querySelectorAll('input:checked')) box.checked = false
          panel.replaceChildren()
          if (type === 'continue') playback(panel)
          resolve({ type, note: feedback?.value ?? '', selected: [...selected], broken: broken?.checked ?? false })
        }
      }
      update()
    })
  }
}

async function createPanel({ view, browser, planNotes, previousDirectory }) {
  await view.addStyleTag({ content: `
    #panel:not(:empty) { display:flex; flex-wrap:wrap; gap:18px; border-top:1px solid #35383f; background:#1a1c20; padding:16px 20px; max-height:50vh; overflow:auto }
    #panel .detail { flex:2 1 320px; overflow-wrap:anywhere; white-space:pre-wrap }
    #panel figure { margin:10px 0 }
    #panel img { display:block; max-width:100%; margin-top:6px }
    #panel small { color:#8fcdff; font-weight:650; letter-spacing:.05em }
    #panel h2 { margin:4px 0 8px; font-size:17px }
    #panel p { margin:4px 0; line-height:1.45 }
    #panel .step { border-top:1px solid #393d43; padding:12px 0; margin-top:8px }
    #panel .step textarea { margin-top:8px }
    #panel .next { color:#afb5bf }
    #panel .fail { color:#ffada6 }
    #panel .actions { flex:1 1 275px; align-self:flex-start; position:sticky; top:0; background:#1a1c20 }
    #panel label { display:flex; align-items:center; gap:6px; margin-bottom:8px }
    #panel textarea { display:block; width:100%; box-sizing:border-box; resize:vertical; background:#101114; color:inherit; font:inherit; padding:10px; border-radius:7px; border:1px solid #454954 }
    #panel .buttons { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; justify-content:end }
    #panel button { border:none; border-radius:6px; font:600 13px system-ui; background:#353942; color:inherit; padding:8px 14px; cursor:pointer }
    #panel button:first-child { background:#91cfff; color:#102334 }
    #panel button:disabled { opacity:.45; cursor:default }
    #panel button:hover { filter:brightness(1.2) }
  ` })
  async function savePlan(entries) {
    await fs.writeFile(planNotes + '.tmp', JSON.stringify(Object.fromEntries(entries)), {
      mode: 0o600, flag: 'wx',
    })
    await fs.rename(planNotes + '.tmp', planNotes)
  }

  let save = Promise.resolve()
  let draft, rejectPending, problem
  function fail(error) {
    problem ??= error
    rejectPending?.(problem)
  }
  const interrupt = () => fail(Error('Review interrupted'))
  await view.exposeFunction('saveReview', note => {
    const write = draft
    save = save.then(() => write(note))
    save.catch(fail)
  })
  await view.evaluate(installPanel)
  view.on('close', interrupt)
  view.on('crash', interrupt)
  browser.on('disconnected', interrupt)
  return {
    async send(event, choices, onDraft) {
      if (problem) throw problem
      draft = event.outline ? savePlan : onDraft
      const images = []
      for (const name of event.previous?.screenshots ?? []) {
        images.push({ name, data: await readPreviousImage(previousDirectory, name) })
      }
      if (problem) throw problem
      const interrupted = new Promise((_, reject) => { rejectPending = reject })
      try {
        const result = await Promise.race([
          interrupted,
          view.evaluate(data => window.showReview(data), { event, choices, images }),
        ])
        await save
        if (problem) throw problem
        return result
      } finally {
        rejectPending = undefined
      }
    },
    async close() {
      view.off('close', interrupt)
      view.off('crash', interrupt)
      browser.off('disconnected', interrupt)
      interrupt()
      await save
    },
  }
}

module.exports = { createPanel }
