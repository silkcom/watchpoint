const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }))
const { review } = require('../packages/playwright/index.cjs')

async function main(dir) {
  for (const key of Object.keys(process.env))
    if (key.startsWith('WP_')) delete process.env[key]

  const step = { id: 'order', title: 'Receipt', next: 'Finish' }
  let view
  const options = name => ({
    chromium, live: true, viewerHeadless: true,
    profile: path.join(dir, name + '-profile'),
    output: path.join(dir, name),
    onViewer(page) {
      view = page
      view.setDefaultTimeout(3000)
    },
  })
  const next = () => view.getByRole('button', { name: 'Next', exact: true }).click()
  const first = options('capture')
  await review(first, async ({ Browser }, stop) => {
    const context = Browser.context()
    stop.nameContext(context, 'Buyer <b>')
    const other = await context.newPage()
    await other.setViewportSize({ width: 477, height: 325 })
    await Promise.all([
      stop(step),
      (async () => {
        await view.locator('[data-id=p2]').getByLabel('Include in feedback').check()
        await view.getByLabel('Feedback', { exact: true }).fill('Review page two')
        await next()
      })(),
    ])
  })
  const read = name => fs.readFile(path.join(first.output, name), 'utf8')
  const replay = JSON.parse(await read('replay.json'))
  assert.deepEqual(replay.findings, [
    { id: 'order', note: 'Review page two', screenshots: ['order-p2.png'] },
  ])
  const report = await read('review.md')
  assert.match(report, /    Buyer <b> · c1 · Page 2 · p2/)
  assert.deepEqual((await fs.readdir(first.output)).filter(f => f.endsWith('.png')), ['order-p2.png'])
  const png = await fs.readFile(path.join(first.output, 'order-p2.png'))
  assert.equal(png.readUInt32BE(16), 477)

  const directory = await fs.realpath(first.output)
  await fs.writeFile(path.join(directory, 'order-Browser.png'), png, { mode: 0o600 })
  const legacy = {
    directory, scenario: 'default', variant: 'default',
    findings: [{ id: 'order', note: 'Legacy report', screenshots: ['order-Browser.png'] }],
  }
  for (const previous of [directory, legacy]) {
    const name = previous === legacy ? 'order-Browser.png' : 'order-p2.png'
    await review({ ...options('replay-' + name), previous }, async (_, stop) => {
      await Promise.all([
        stop(step),
        (async () => {
          const image = view.getByRole('img', { name })
          await image.waitFor()
          assert.equal(await image.evaluate(async img => {
            await img.decode()
            return img.naturalWidth
          }), 477)
          await next()
        })(),
      ])
    })
  }

  const before = { id: 'before', title: 'Before', next: 'Receipt' }
  const target = { scenario: 'default', variant: 'default', id: 'order' }
  const closed = options('closed')
  await review({ ...closed, target }, async ({ Browser }, stop) => {
    await stop(before)
    const extra = await Browser.context().newPage()
    await Promise.all([
      stop(step),
      (async () => {
        await view.locator('[data-id=p2]').getByLabel('Include in feedback').check()
        await extra.close()
        await Browser.context().newPage()
        await view.getByText(/p2 closed/).waitFor()
        await view.getByLabel('Feedback', { exact: true }).fill('Already closed')
        await next()
      })(),
    ])
  })
  const warning = await fs.readFile(path.join(closed.output, 'review.md'), 'utf8')
  assert.match(warning, /before — Before[\s\S]*Decision — automatic/)
  assert.match(warning, /Already closed[\s\S]*Capture failed for p2.*closed/)
  assert.equal((await fs.readdir(closed.output)).some(f => f.endsWith('.png')), false)
}

fs.mkdtemp(path.join(os.tmpdir(), 'live-evidence-')).then(dir =>
  main(dir).finally(() => fs.rm(dir, { recursive: true, force: true })),
).catch(error => {
  console.error(error)
  process.exitCode = 1
})
