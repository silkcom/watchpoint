const { test, expect } = require('@playwright/test')
const { review } = require('@watchpoint/playwright')
const { createHash } = require('node:crypto')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

// One reviewed step. Check the wording and assertion before changing this pin.
async function readStep() {
  const file = 'tests/publish.behavior.md'
  const text = (await fs.readFile(file, 'utf8')).replaceAll('\r\n', '\n').trim()
  const revision = createHash('sha256').update(text).digest('hex')
  if (revision !== '801c02f7168d290d131f3b8945bd398bd3f0683162ed193e3a9e640a57c3bfb1')
    throw Error(file + ':1 — review changed step publish and its assertion')
  const [heading, given, when, then] = text.split('\n')
  const [id, title] = heading.slice(3).split(' — ')
  return { id, title, given, when, then, revision, ref: file + ':1' }
}

async function publish({ author }, stop, step) {
  await stop.plan?.([step])
  const check = stop.forRole?.('author') ?? expect
  await stop.progress?.('author', step.given, { record: true, source: step.ref })
  await author.setContent(`<p role="status">Draft</p>
    <button onclick="document.querySelector('p').textContent='Published'">Publish</button>`)
  const status = author.getByRole('status')
  await check(status, step.given).toHaveText('Draft')
  await stop.progress?.('author', step.when, { record: true })
  stop.expected?.(step.then)
  await author.getByRole('button', { name: 'Publish' }).click()
  await check(status, step.then).toHaveText('Published')
  await stop({ id: step.id, title: step.title, revision: step.revision, next: 'Finish' })
}

async function automated({ page }) {
  await publish({ author: page }, async () => {}, await readStep())
}

async function live({ playwright, browserName, browser, page }, testInfo) {
  return desktop({ playwright, browserName, browser, page }, testInfo)
}

async function embedded({ playwright, browserName }, testInfo) {
  return desktop({ playwright, browserName }, testInfo)
}

async function desktop({ playwright, browserName, browser, page }, testInfo) {
  if (!page && browserName !== 'chromium') throw Error('Desktop review requires Chromium')
  const step = await readStep()
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'review-'))
  const output = path.join(root, 'evidence')
  const profile = path.join(root, 'profile')
  console.log('Evidence directory', output)
  try {
    const result = await review({
      chromium: playwright.chromium, expect, testInfo, output, profile,
      ...(page && { browser, attach: true, browserRevision: 'publish-fixture-v1' }),
      scenario: 'publish', variant: 'draft', roles: ['author'],
      outline: [step], previous: process.env.PRIOR_REVIEW || undefined,
    }, (pages, stop) => {
      if (page) stop.nameContext(page.context(), 'author')
      return publish(page ? { author: page } : pages, stop, step)
    })
    if (result?.requested || result?.excluded)
      test.skip(true, 'Review deferred or excluded')
  } finally {
    await fs.rm(profile, { recursive: true, force: true })
  }
}

const reviewMode = process.env.WP_LIVE === '1' ? live : embedded
test('publish draft', process.env.WP_DESKTOP ? reviewMode : automated)
