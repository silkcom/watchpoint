// All simulated review decisions and receipts belong to this temporary fixture.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium, devices } = require(require.resolve('playwright', { paths: [process.cwd()] }))
const { begin, state } = require('../packages/playwright/approvals.cjs')
const { review } = require('../packages/playwright')

async function main(dir) {
  for (const name of Object.keys(process.env))
    if (name.startsWith('WP_')) delete process.env[name]

  const args = [path.join(dir, 'records'), 'checkout', __filename]
  const step = { id: 'cart', title: 'Check cart', next: 'Finish' }
  let number = 0
  async function run(settings, decision) {
    const attempt = begin(...args, false)
    process.env.WP_REVIEW_SESSION = attempt.session
    const output = path.join(dir, 'run-' + ++number)
    let interaction, timeout, failure
    try {
      await review({
        chromium, live: true, viewerHeadless: true, outline: [step],
        output, profile: output + '-profile', ...settings,
        onViewer(view) {
          timeout = setTimeout(() => view.close().catch(() => {}), 8000)
          if (!decision) return
          interaction = (async () => {
            for (const name of ['Start', 'Next', decision]) {
              await view.getByRole('button', { name, exact: true }).click({ timeout: 3000 })
            }
          })().catch(async error => {
            failure = error
            await view.close().catch(() => {})
          })
        },
      }, async (_, stop) => stop(step))
    } finally {
      clearTimeout(timeout)
      await interaction
      if (failure) throw failure
    }
    const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
    if (decision) assert.match(report, /Decision — next/)
    else assert.match(report, /Decision — automatic/)
    attempt.finish(true)
    return state(...args)
  }

  const managed = Browser => ({ contextOptions: { Browser } })
  const phone = devices['iPhone 13']
  await run(managed(phone), 'Approve')
  await run(managed({ ...phone, viewport: { height: 664, width: 390 } }))
  const wide = managed({ ...phone, viewport: { width: 844, height: 390 } })
  assert.equal((await run(wide, 'Later')).status, 'changed')
  await run(wide, 'Approve')
  await run(wide)

  const desktop = {
    offline: true, permissions: ['geolocation', 'notifications'],
    locale: 'en-US', timezoneId: 'America/Denver', colorScheme: 'dark',
  }
  await run(managed(desktop), 'Approve')
  await run(managed({ ...desktop, permissions: ['notifications', 'geolocation'] }))
  await run(managed({ ...desktop, offline: false }), 'Approve')

  const opaque = secret => managed({
    storageState: { cookies: [], origins: [{
      origin: 'http://127.0.0.1', localStorage: [{ name: 'token', value: secret }],
    }] },
    httpCredentials: { username: 'fixture', password: secret },
    extraHTTPHeaders: { Authorization: secret },
  })
  await assert.rejects(run(opaque('private-example'), 'Approve'), /browserRevision/)
  const settings = { ...opaque('private-example'), browserRevision: 'signed-in-v1' }
  const record = await run(settings, 'Approve')
  assert.doesNotMatch(JSON.stringify(record), /private-example/)
  await run({ ...settings, ...opaque('rotated-secret') })
  await run({ ...settings, browserRevision: 'signed-in-v2' }, 'Approve')
  await assert.rejects(run({ ...settings, browserRevision: '  ' }, 'Approve'), /browserRevision/)
  await assert.rejects(run(managed({ unknownSetting: true }), 'Approve'), /browserRevision/)

  const browser = await chromium.launch({ args: ['--use-mock-keychain'] })
  try {
    await assert.rejects(run({ browser }, 'Approve'), /browserRevision/)
    await assert.rejects(run({ browser, attach: true }, 'Approve'), /browserRevision/)
    const supplied = { browser, browserRevision: 'browser-v1' }
    await run(supplied, 'Approve')
    await run(supplied)
    await run({ ...supplied, attach: true }, 'Approve')
  } finally {
    await browser.close()
  }
}

fs.mkdtemp(path.join(os.tmpdir(), 'live-revisions-')).then(dir =>
  main(dir).finally(() => fs.rm(dir, { recursive: true, force: true })),
).catch(error => {
  console.error(error)
  process.exitCode = 1
})
