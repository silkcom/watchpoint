// The reviewer and all approvals here belong only to a disposable fixture.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { begin, state } = require('../packages/playwright/approvals.cjs')
const { sessions } = require('../examples/sessions.cjs')

async function inspect(view) {
  const button = name => view.getByRole('button', { name, exact: true }).click()
  const heading = name =>
    view.getByRole('heading', { name, exact: true }).waitFor()
  await button('Start')
  await heading('Trip details keep the desktop login')
  assert.equal(await view.locator('#gallery canvas').count(), 4)
  const popup = view.locator('[data-id=p4]')
  assert.equal(await popup.locator('.name').textContent(), 'Alex · Desktop')
  assert.equal(await popup.locator('.page').textContent(), 'Page 2')
  await popup.getByLabel('Include in feedback').check()
  await view
    .getByLabel('Feedback', { exact: true })
    .fill('Inspect the trip details')
  await button('Next')
  await heading('The phone can work offline')
  await popup.waitFor({ state: 'detached' })
  assert.equal(await view.locator('#gallery canvas').count(), 3)
  await button('Next')
  await heading('Jo returns to the same trip')
  await button('Next')
  await button('Approve')
}

async function verify(dir) {
  for (const key of Object.keys(process.env))
    if (key.startsWith('WP_')) delete process.env[key]
  await sessions()
  const args = [
    path.join(dir, 'records'),
    'trips',
    require.resolve('../examples/sessions.cjs'),
  ]
  for (const mode of ['review', 'automatic']) {
    const attempt = begin(...args, false)
    process.env.WP_REVIEW_SESSION = attempt.session
    const output = path.join(dir, mode)
    let interaction, failure, timeout
    try {
      await sessions({
        live: true,
        viewerHeadless: true,
        output,
        onViewer(view) {
          view.setDefaultTimeout(5000)
          timeout = setTimeout(() => view.close().catch(() => {}), 15000)
          if (mode === 'review')
            interaction = inspect(view).catch(async error => {
              failure = error
              await view.close().catch(() => {})
            })
        },
      })
    } finally {
      clearTimeout(timeout)
      await interaction
      if (failure) throw failure
    }
    await assert.rejects(fs.access(output + '-profile'), { code: 'ENOENT' })
    attempt.finish(true)
    assert.equal(state(...args).status, 'approved')
    const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
    assert.match(
      report,
      /shared — Trip details[\s\S]*offline — The phone[\s\S]*resume — Jo returns/,
    )
    const images = (await fs.readdir(output)).filter(f => f.endsWith('.png'))
    if (mode === 'review') {
      assert.match(report, /Decision — approve/)
      assert.deepEqual(images, ['shared-p4.png'])
      const replay = JSON.parse(
        await fs.readFile(path.join(output, 'replay.json'), 'utf8'),
      )
      assert.deepEqual(replay.findings, [
        { id: 'shared', note: 'Inspect the trip details', screenshots: images },
      ])
      const png = await fs.readFile(path.join(output, images[0]))
      assert.equal(png.readUInt32BE(16), 1440)
    } else {
      assert.equal(report.match(/Decision — automatic/g)?.length, 3)
      assert.deepEqual(images, [])
    }
  }
}
fs.mkdtemp(path.join(os.tmpdir(), 'sessions-parity-'))
  .then(dir =>
    verify(dir).finally(() => fs.rm(dir, { recursive: true, force: true })),
  )
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
