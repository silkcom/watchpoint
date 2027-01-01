async function streamSurface(page, onFrame, onError) {
  let sending = false
  let pending
  if (!page.screencast) throw new Error('Playwright screencast unavailable')
  let stopped = false
  const close = () => fail(new Error('Surface page closed'))
  const crash = () => fail(new Error('Surface page crashed'))
  async function stop() {
    if (stopped) return
    stopped = true
    pending = undefined
    page.off('close', close)
    page.off('crash', crash)
    if (!page.isClosed()) await page.screencast.stop()
  }
  function fail(error) {
    if (stopped) return
    stop().catch(() => {})
    onError(error)
  }

  await page.screencast.start({
    size: { width: 1920, height: 1080 },
    quality: 80,
    fps: 20,
    async onFrame(frame) {
      if (stopped) return
      pending = frame
      if (sending) return
      sending = true
      try {
        while (pending) {
          const { data, viewportWidth: width, viewportHeight: height } = pending
          pending = undefined
          await onFrame({ data: data.toString('base64'), width, height })
        }
      } catch (error) {
        fail(error)
      } finally {
        sending = false
      }
    },
  })
  page.once('close', close)
  page.once('crash', crash)
  if (page.isClosed()) close()
  return stop
}

const gestures = new WeakMap()
const taps = new WeakMap()

async function dispatchInput(page, event) {
  const { type, button, x, y } = event
  if (
    type === 'pointerdown' &&
    button === 'left' &&
    (await page.evaluate(() =>
      navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches))
  ) {
    if (page.context().browser().browserType().name() === 'chromium')
      gestures.set(page, await page.context().newCDPSession(page))
    else taps.set(page, { x, y })
  }
  // Other engines expose native taps only. Never turn a drag into a tap.
  const tap = taps.get(page)
  if (tap && type.startsWith('pointer')) {
    if (Math.hypot(x - tap.x, y - tap.y) > 8) tap.moved = true
    if (type === 'pointerup' || type === 'pointercancel') {
      taps.delete(page)
      if (type === 'pointerup' && !tap.moved)
        await page.touchscreen.tap(tap.x, tap.y)
    }
    return
  }
  const session = gestures.get(page)
  if (session && type.startsWith('pointer')) {
    const action = {
      pointerdown: 'touchStart',
      pointermove: 'touchMove',
      pointerup: 'touchEnd',
      pointercancel: 'touchCancel',
    }[type]
    const ending = action === 'touchEnd' || action === 'touchCancel'
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: action,
        touchPoints: ending ? [] : [{ x, y }],
      })
    } catch (error) {
      gestures.delete(page)
      await session.detach().catch(() => {})
      throw error
    }
    if (ending) {
      gestures.delete(page)
      await session.detach()
    }
    return
  }
  switch (type) {
    case 'pointermove':
      return page.mouse.move(x, y)
    case 'pointerdown':
      await page.mouse.move(x, y)
      return page.mouse.down({ button })
    case 'pointercancel':
    case 'pointerup':
      return page.mouse.up({ button })
    case 'wheel':
      await page.mouse.move(x, y)
      return page.mouse.wheel(event.deltaX, event.deltaY)
    case 'keydown':
    case 'keyup':
      try {
        if (type === 'keydown') await page.keyboard.down(event.key)
        else await page.keyboard.up(event.key)
      } catch (error) {
        // Playwright's US key map doesn't cover every physical keyboard.
        if (!error.message.includes('Unknown key:')) throw error
        if (type === 'keydown' && [...event.key].length === 1)
          await page.keyboard.insertText(event.key)
      }
      return
    case 'text':
      return page.keyboard.insertText(event.text)
    default:
      throw new Error('Unknown surface input')
  }
}

// Serialized into the viewer. Keep browser-side dependencies local.
function mountSurface(canvas, send) {
  canvas.style.objectFit = 'contain'
  canvas.tabIndex = 0
  canvas.style.touchAction = 'none'
  canvas.oncontextmenu = e => e.preventDefault()
  const keyboard = document.createElement('textarea')
  keyboard.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none'
  keyboard.tabIndex = -1
  keyboard.setAttribute('aria-label', 'Remote keyboard')
  canvas.after(keyboard)
  canvas.onfocus = () => keyboard.focus({ preventScroll: true })
  keyboard.onbeforeinput = e => {
    e.preventDefault()
    if (e.data && !e.isComposing) send({ type: 'text', text: e.data })
  }
  keyboard.oncompositionend = e => {
    if (e.data) send({ type: 'text', text: e.data })
  }
  const held = new Map()
  keyboard.onblur = () => {
    for (const key of held.values()) send({ type: 'keyup', key })
    held.clear()
  }
  keyboard.onkeydown = keyboard.onkeyup = e => {
    if (e.isComposing || e.key === 'Dead' || e.key === 'Process') return
    e.preventDefault()
    e.stopPropagation()
    const code = e.code || e.key
    const key = held.get(code) || e.key
    if (e.type === 'keydown') held.set(code, key)
    else held.delete(code)
    send({ type: e.type, key })
  }
  function pointer(e) {
    e.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const scale = Math.min(
      rect.width / canvas.width,
      rect.height / canvas.height,
    )
    const x =
      (e.clientX - rect.left - rect.width / 2) / scale + canvas.width / 2
    const y =
      (e.clientY - rect.top - rect.height / 2) / scale + canvas.height / 2
    const outside = x < 0 || y < 0 || x >= canvas.width || y >= canvas.height
    if (outside && !canvas.hasPointerCapture(e.pointerId)) return
    if (e.type === 'pointerdown') {
      canvas.focus()
      canvas.setPointerCapture(e.pointerId)
    }
    send({
      type: e.type,
      x,
      y,
      button: ['left', 'middle', 'right'][e.button],
      deltaX: e.deltaX,
      deltaY: e.deltaY,
    })
  }
  for (const type of [
    'pointerdown',
    'pointerup',
    'pointermove',
    'pointercancel',
    'wheel',
  ])
    canvas.addEventListener(type, pointer, { passive: false })
  const context = canvas.getContext('2d')
  return async ({ data, width, height }) => {
    const image = new Image()
    image.src = 'data:image/jpeg;base64,' + data
    await image.decode()
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    context.drawImage(image, 0, 0, width, height)
  }
}

module.exports = { dispatchInput, streamSurface, mountSurface }
