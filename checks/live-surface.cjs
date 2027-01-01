// Run with Node from a trusted Playwright project.
const assert = require('node:assert/strict')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const {
  streamSurface,
  mountSurface,
  dispatchInput,
} = require('../packages/playwright/surface.cjs')

async function verify() {
  const browser = await chromium.launch()
  try {
    const target = await browser.newPage({
      viewport: { width: 800, height: 400 },
      deviceScaleFactor: 2,
    })
    const viewer = await browser.newPage()
    viewer.setDefaultTimeout(3000)
    target.setDefaultTimeout(3000)
    await target.setContent(
      '<style>body {background:red;height:1500px} input {position:absolute;left:580px;top:280px;width:100px;height:40px}</style><input>',
    )
    await viewer.setContent(
      '<style>body {margin:0} canvas {width:400px;height:400px}</style><canvas></canvas>',
    )
    let queue = Promise.resolve()
    await viewer.exposeFunction('send', event => {
      queue = queue.then(() => dispatchInput(target, event))
      return queue
    })
    await viewer.evaluate(
      `window.draw = (${mountSurface})(document.querySelector('canvas'), window.send)`,
    )
    let failure
    const stop = await streamSurface(
      target,
      frame => viewer.evaluate(frame => window.draw(frame), frame),
      error => {
        failure = error
      },
    )
    const color = channel =>
      viewer.waitForFunction(channel => {
        const pixel = document
          .querySelector('canvas')
          .getContext('2d')
          .getImageData(50, 50, 1, 1).data
        return pixel[channel] > 230 && pixel[1] < 20
      }, channel)
    await color(0)
    await target.evaluate(() => (document.body.style.background = 'blue'))
    await color(2)
    await viewer.mouse.click(300, 250)
    await target.waitForFunction(
      () => document.activeElement.tagName === 'INPUT',
    )
    await viewer.keyboard.type('abc')
    await viewer.keyboard.press('Shift+ArrowLeft')
    await viewer.keyboard.type('Z')
    await viewer.keyboard.insertText('世界')
    // Native layouts can report keys that are absent on a US keyboard.
    await viewer.evaluate(() => {
      for (const key of ['é', 'Globe'])
        for (const type of ['keydown', 'keyup'])
          document.activeElement.dispatchEvent(new KeyboardEvent(type, { key }))
    })
    await target.waitForFunction(
      () => document.querySelector('input').value === 'abZ世界é',
    )
    await target.evaluate(
      () =>
        (document.onkeydown = e => {
          window.shift = e.shiftKey
        }),
    )
    await viewer.keyboard.down('Shift')
    await viewer.evaluate(() => document.activeElement.blur())
    await viewer.keyboard.up('Shift')
    await viewer.mouse.click(300, 250)
    await viewer.keyboard.press('a')
    await target.waitForFunction(() => window.shift === false)
    await viewer
      .locator('canvas')
      .evaluate(canvas => (canvas.style.width = '1000px'))
    await target.evaluate(() => {
      window.drag = []
      document.onmousedown = document.onmouseup = e =>
        drag.push([e.clientX, e.clientY])
      document.onmousemove = e => {
        if (e.buttons) drag.push([e.clientX, e.clientY])
      }
    })
    await viewer.mouse.move(200, 100)
    await viewer.mouse.down()
    await viewer.mouse.move(300, 200)
    await viewer.mouse.up()
    await target.waitForFunction(() => drag.length >= 3)
    assert.deepEqual(await target.evaluate(() => drag), [
      [100, 100],
      [200, 200],
      [200, 200],
    ])
    assert.deepEqual(
      await target.evaluate(() => [innerWidth, innerHeight]),
      [800, 400],
    )
    await viewer.mouse.wheel(0, 200)
    await target.waitForFunction(() => scrollY === 200)
    await queue
    assert.equal(failure, undefined)
    await target.close()
    assert.match(failure.message, /closed/)
    await stop()
  } finally {
    await browser.close()
  }
}
verify().catch(error => {
  console.error(error)
  process.exitCode = 1
})
