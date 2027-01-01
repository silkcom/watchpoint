const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium, expect } = require(require.resolve('@playwright/test', { paths: [process.cwd()] }))
const { review } = require('../packages/playwright/index.cjs')

async function main(dir) {
  for (const name of Object.keys(process.env))
    if (name.startsWith('WP_')) delete process.env[name]

  const output = path.join(dir, 'review')
  const options = {
    chromium, expect, live: true, viewerHeadless: true, output,
  }
  let view
  await review({
    ...options, humanRequired: true,
    outline: [{ id: 'order', title: 'Inspect the receipt', then: 'Check the total' }],
    onViewer(page) {
      view = page
      view.setDefaultTimeout(5000)
    },
  }, async ({ Browser }, stop) => {
    await stop.progress('Browser', 'Opening the purchase')
    await Browser.setContent('<h1>Receipt</h1>')
    await stop.expect('Browser', Browser.locator('h1'), 'Receipt visible').toHaveText('Receipt')
    await Promise.all([
      stop({ id: 'order', title: 'Receipt', next: 'Finish' }),
      (async () => {
        await view.getByText(/PASS Browser/).waitFor()
        const feedback = view.getByLabel('Feedback', { exact: true })
        await feedback.fill('First note')
        await view.getByRole('button', { name: 'Plan & activity' }).click()
        const history = view.getByRole('region', { name: 'Plan & activity' })
        await history.getByText('Inspect the receipt').waitFor()
        await history.getByText(/Check the total/).waitFor()
        await history.getByText(/Opening the purchase/).waitFor()
        await history.getByText(/PASS Browser/).waitFor()
        await view.keyboard.press('Escape')
        await history.waitFor({ state: 'hidden' })
        assert.equal(await feedback.inputValue(), 'First note')
        await feedback.fill('Final note')
        await view.getByRole('button', { name: 'Next', exact: true }).click()
      })(),
    ])
    await Promise.all([
      stop.handoff({ id: 'sign', role: 'Browser', action: 'Sign receipt', next: 'Send' }),
      view.getByRole('button', { name: 'Finished' }).click(),
    ])
    await Promise.all([
      stop({ id: 'send', title: 'Send receipt', next: 'Check inbox' }),
      view.getByRole('button', { name: 'Continue' }).click(),
    ])
    await stop.progress('Browser', 'Checking inbox')
    await stop({ id: 'sent', title: 'Sent', next: 'Pause' })
    await view.getByRole('button', { name: 'Pause at next' }).click()
    await Promise.all([
      stop({ id: 'paused', title: 'Paused', next: 'Finish' }),
      view.getByRole('button', { name: 'Next', exact: true }).click(),
    ])
  })
  const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
  assert.match(report, /PASS Browser/)
  assert.match(report, /Final note/)
  assert.match(report, /Finished — reviewer confirmed completion/)
  assert.match(report, /sent — Sent[\s\S]+Decision — automatic/)
  assert.match(report, /paused — Paused[\s\S]+Decision — next/)
  assert.doesNotMatch(report, /First note|Draft/)
  assert.match(report, /Scenario complete/)

  const replay = path.join(dir, 'replay')
  await review({
    ...options, output: replay,
    previous: {
      directory: await fs.realpath(output), scenario: 'default', variant: 'default',
      findings: [{ id: 'order', note: 'Final note', fix: '<b>Changed</b>' }],
    },
    onViewer(page) {
      view = page
      view.setDefaultTimeout(3000)
    },
  }, async (_, stop) => {
    await Promise.all([
      stop({ id: 'order', title: 'Receipt', next: 'Finish' }),
      (async () => {
        await view.getByText(/Final note/).waitFor()
        await view.getByText(/<b>Changed<\/b>/).waitFor()
        await view.getByLabel('Still broken').check()
        await view.getByRole('button', { name: 'Next', exact: true }).click()
      })(),
    ])
  })
  assert.match(await fs.readFile(path.join(replay, 'review.md'), 'utf8'), /Still broken/)

  const failure = Error('checkout failed')
  let held
  let inspect
  const failed = review({
    ...options, output: path.join(dir, 'failure'),
    onViewer(view) {
      view.setDefaultTimeout(5000)
      inspect = (async () => {
        try {
          await view.getByText(/FAIL — scenario stopped/).waitFor()
          assert.equal(await held.title(), 'Checkout')
          await view.getByRole('button', { name: 'End run' }).click()
        } catch (error) {
          await view.close()
          return error
        }
      })()
    },
  }, async ({ Browser }) => {
    held = Browser
    await held.setContent('<title>Checkout</title>')
    throw failure
  })
  await assert.rejects(failed, error => error === failure)
  assert.equal(await inspect, undefined)
  assert.equal(held.isClosed(), true)

  await assert.rejects(review({
    ...options, output: path.join(dir, 'interrupted'),
    onViewer(page) { view = page },
  }, async (_, stop) => {
    const timer = setTimeout(() => view.close().catch(() => {}), 4000)
    try {
      await Promise.all([
        stop({ id: 'interrupt', title: 'Interrupt me', next: 'Finish' }),
        view.getByText('Interrupt me').waitFor().then(() => stop.browser.close()),
      ])
    } finally {
      clearTimeout(timer)
    }
  }), /Review interrupted/)

  async function crashPage(page) {
    const session = await page.context().newCDPSession(page)
    const crashed = page.waitForEvent('crash', { timeout: 3000 })
    session.send('Page.crash').catch(() => {})
    await crashed
  }
  const crash = Error('Original checkout error')
  const crashOutput = path.join(dir, 'crash')
  let peer
  await assert.rejects(review({
    ...options, output: crashOutput,
    roles: ['Buyer', 'Seller'],
    onViewer(page) {
      page.setDefaultTimeout(5000)
      inspect = (async () => {
        await page.getByText('Live stream unavailable').waitFor()
        await page.getByText(/FAIL — scenario stopped/).waitFor()
        await page.locator('[data-id=p2] canvas').click()
        await peer.waitForFunction(() => window.clicked, null, { timeout: 2000 })
        await page.locator('[data-id=p2]').getByLabel('Include in feedback').check()
        await page.getByLabel('Feedback', { exact: true }).fill('Seller still online')
        await page.getByRole('button', { name: 'End run' }).click()
      })().catch(async error => {
        await page.close().catch(() => {})
        return error
      })
    },
  }, async ({ Buyer, Seller }) => {
    peer = Seller
    await Seller.setContent('<script>document.onclick = () => window.clicked = true</script>')
    await crashPage(Buyer)
    throw crash
  }), error => error === crash)
  assert.equal(await inspect, undefined)
  const crashReport = await fs.readFile(path.join(crashOutput, 'review.md'), 'utf8')
  assert.match(crashReport, /Seller still online/)
  assert.match(crashReport, /watchpoint.final-p2.png/)

  const replayFailure = JSON.parse(await fs.readFile(path.join(crashOutput, 'replay.json')))
  assert.equal(replayFailure.findings[0].note, 'Seller still online')
  await review({
    ...options, previous: await fs.realpath(crashOutput),
    output: path.join(dir, 'fixed'),
    onViewer(page) {
      inspect = (async () => {
        await page.getByText(/Previous note · Seller still online/).waitFor({ timeout: 3000 })
        await page.getByRole('button', { name: 'Next', exact: true }).click()
      })().catch(async error => {
        await page.close().catch(() => {})
        return error
      })
    },
  }, async () => {})
  assert.equal(await inspect, undefined)

  await assert.rejects(review({
    ...options, output: path.join(dir, 'skip'),
    onViewer(page) {
      inspect = page.getByRole('button', { name: 'Skip test' })
        .click({ timeout: 3000 }).catch(async error => {
          await page.close().catch(() => {})
          return error
        })
    },
  }, async ({ Browser }, stop) => {
    await stop.recover({ id: 'retry', title: 'Retry', next: 'Check' }, async () => {
      await crashPage(Browser)
      throw crash
    })
  }), error => error === crash)
  assert.equal(await inspect, undefined)

  const recovery = Error('action failed')
  await assert.rejects(review({
    ...options, output: path.join(dir, 'resume'),
    onViewer(page) { view = page },
  }, async (_, stop) => {
    await Promise.all([
      stop.recover({ id: 'recover', title: 'Retry checkout', next: 'Retry' },
        async () => { throw recovery }),
      view.getByRole('button', { name: 'Next', exact: true }).click({ timeout: 3000 }),
    ])
    await stop.progress('Browser', 'Retried checkout', { record: true })
  }), error => error === recovery)
  assert.match(await fs.readFile(path.join(dir, 'resume', 'review.md'), 'utf8'), /Retried checkout/)

  await assert.rejects(review({
    ...options, output: path.join(dir, 'close'),
    onViewer(page) { view = page },
  }, async (_, stop) => {
    await Promise.all([
      stop({ id: 'quit', title: 'Stop here', next: 'Finish' }),
      view.getByText('Stop here').waitFor().then(() => view.close()),
    ])
  }), /Review interrupted/)

  const { begin } = require('../packages/playwright/approvals.cjs')
  const session = begin(path.join(dir, 'state'), 'example', __filename, false)
  process.env.WP_REVIEW_SESSION = session.session
  process.env.WP_ASSISTED = '1'
  for (const id of ['watchpoint.approve', 'watchpoint.final', 'watchpoint.plan']) {
    await assert.rejects(review({
      ...options, output: path.join(dir, id),
      outline: [{ id, title: 'Reserved step' }],
      onViewer(view) { return view.close() },
    }, () => {}), /Reserved checkpoint/)
  }
  const plan = path.join(dir, 'plan')
  let action
  const result = await review({
    ...options, output: plan,
    description: '  Verify <receipt> details\n before archiving.  ',
    outline: [
      { id: 'receipt', title: 'Receipt', then: 'A receipt is visible' },
      { id: 'archive', title: 'Archive receipt' },
    ],
    onViewer(view) {
      view.setDefaultTimeout(5000)
      action = (async () => {
        await view.getByText(/A receipt is visible/).waitFor()
        const summary = 'Verify <receipt> details before archiving.'
        assert.equal(await view.locator('#panel h2 + .suite-description').textContent(), summary)
        await view.getByRole('button', { name: 'Plan & activity' }).click()
        await view.locator('#history').getByText(summary, { exact: true }).waitFor()
        await view.keyboard.press('Escape')
        const fix = view.getByRole('button', { name: 'Fix now' })
        assert.equal(await fix.isDisabled(), true)
        await view.getByText('Archive receipt').waitFor()
        assert.equal(await view.locator('#panel').getByRole('textbox').count(), 1)
        const note = view.getByLabel('Plan feedback')
        await note.fill('    ')
        assert.equal(await fix.isDisabled(), true)
        await note.fill('Old note')
        await note.fill('Add a timestamp')
        await fix.click()
      })().catch(async error => {
        await view.close()
        return error
      })
    },
  }, () => assert.fail('A requested revision must skip the scenario'))
  assert.equal(await action, undefined)
  assert.deepEqual(result, { requested: 'fixNow' })
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(plan, 'plan-notes.json'))),
    { note: 'Add a timestamp' })
  assert.match(await fs.readFile(path.join(plan, 'review.md'), 'utf8'), /Add a timestamp/)
  session.finish(true)
  delete process.env.WP_REVIEW_SESSION
  const replayPlan = path.join(dir, 'replay-plan')
  await review({
    ...options, output: replayPlan, previous: await fs.realpath(plan),
    outline: [{ id: 'receipt', title: 'Updated receipt' }],
    onViewer(page) {
      page.setDefaultTimeout(5000)
      action = (async () => {
        await page.getByText('Previous note · Add a timestamp').waitFor()
        await page.getByText('Updated receipt', { exact: true }).waitFor()
        assert.equal(await page.locator('#panel .suite-description').count(), 0)
        assert.equal(await page.getByRole('button', { name: 'Request fixes' }).count(), 0)
        await page.getByLabel('Plan feedback').fill('Plan response')
        await page.getByRole('button', { name: 'Start' }).click()
        const feedback = page.getByLabel('Feedback', { exact: true })
        await feedback.fill('Checkpoint response')
        await page.getByRole('button', { name: 'Next', exact: true }).click()
      })().catch(async error => {
        console.error(error)
        await page.close()
        return error
      })
    },
  }, async (_, stop) => {
    await stop({ id: 'receipt', title: 'Receipt', next: 'Finish' })
  })
  assert.equal(await action, undefined)
  const saved = JSON.parse(await fs.readFile(path.join(replayPlan, 'replay.json')))
  assert.deepEqual(saved.findings.map(({ id, note }) => [id, note]), [
    ['receipt', 'Checkpoint response'], ['watchpoint.plan', 'Plan response'],
  ])

  for (const decision of ['Later', 'Approve']) {
    const tracked = begin(path.join(dir, 'state'), 'tracked', __filename, false)
    process.env.WP_REVIEW_SESSION = tracked.session
    await review({
      ...options, output: path.join(dir, decision),
      outline: [{ id: 'receipt', title: 'Receipt' }],
      onViewer(page) {
        view = page
        view.setDefaultTimeout(5000)
        action = (async () => {
          await view.getByRole('button', { name: 'Start' }).click()
          await view.getByRole('button', { name: 'Next', exact: true }).click()
          await view.getByRole('button', { name: 'Later' }).waitFor()
          await view.getByRole('button', { name: 'Approve' }).waitFor()
          assert.equal(await view.getByLabel('Feedback', { exact: true }).count(), 0)
          assert.equal(await view.getByRole('checkbox').count(), 0)
          await view.getByRole('button', { name: decision }).click()
        })().catch(async error => {
          console.error(error)
          await view.close()
          return error
        })
      },
    }, async (_, stop) => {
      await stop({ id: 'receipt', title: 'Receipt', next: 'Finish' })
    })
    assert.equal(await action, undefined)
    tracked.finish(true)
    const { state } = require('../packages/playwright/approvals.cjs')
    assert.equal(state(path.join(dir, 'state'), 'tracked', __filename).status,
      decision === 'Approve' ? 'approved' : 'new')
  }
}

fs.mkdtemp(path.join(os.tmpdir(), 'live-review-')).then(dir =>
  main(dir).finally(() => fs.rm(dir, { recursive: true, force: true })),
).catch(error => {
  console.error(error)
  process.exitCode = 1
})
