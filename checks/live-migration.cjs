// Run in a trusted Playwright Test project with headed and headless Chromium.
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

async function publishFixture(dir) {
  const host = { paths: [process.cwd()] }
  const tests = path.join(dir, 'tests')
  const examples = path.resolve(__dirname, '../skills/watchpoint/examples')
  await fs.mkdir(tests)
  for (const file of ['publish.spec.cjs', 'publish.behavior.md'])
    await fs.copyFile(path.join(examples, file), path.join(tests, file))
  // Check observable fixture state after the example has returned ownership.
  await fs.appendFile(
    path.join(tests, 'publish.spec.cjs'),
    `
    test.afterEach(async ({ page }) => {
      await expect(page.getByRole('status')).toHaveText('Published',{timeout:1500})
    })
  `,
  )
  const scope = path.join(dir, 'node_modules', '@watchpoint')
  await fs.mkdir(scope, { recursive: true })
  await fs.symlink(
    path.resolve(__dirname, '../packages/playwright'),
    path.join(scope, 'playwright'),
  )
  const env = { ...process.env, TMPDIR: dir }
  for (const key of Object.keys(env))
    if (key.startsWith('WP_') || key === 'PRIOR_REVIEW') delete env[key]
  env.NODE_PATH = path.resolve(
    path.dirname(require.resolve('@playwright/test/package.json', host)),
    '../..',
  )
  const run = [
    require.resolve('@playwright/test/cli', host),
    'test',
    '--workers=1',
    '--timeout=12000',
  ]
  for (const args of [
    run,
    [
      require.resolve('../cli.cjs'),
      '--live',
      '--continuous',
      '--',
      process.execPath,
      ...run,
    ],
  ]) {
    const { stdout } = await promisify(execFile)(process.execPath, args, {
      cwd: dir,
      env,
      timeout: 25000,
    })
    assert.match(stdout, /1 passed/)
    if (args !== run) {
      const output = stdout.match(/Evidence directory (.+)/)[1]
      const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
      assert.match(report, /PASS author.*Published/)
    }
  }
}

async function verify(dir) {
  for (const key of Object.keys(process.env))
    if (key.startsWith('WP_')) delete process.env[key]
  await publishFixture(dir)
  const { publish } = require('../examples/pair.cjs')
  const { chromium } = require(
    require.resolve('playwright', { paths: [process.cwd()] }),
  )
  await publish({ chromium, headless: true })
  const output = path.join(dir, 'pair')
  let interaction, failure
  try {
    await publish(
      {
        chromium,
        live: true,
        viewerHeadless: true,
        output,
        profile: path.join(dir, 'profile'),
        onViewer(view) {
          view.setDefaultTimeout(5000)
          interaction = (async () => {
            const click = name =>
              view.getByRole('button', { name, exact: true }).click()
            await click('Next')
            await view.getByRole('button', { name: 'Finished' }).waitFor()
            const author = view.locator('[data-id=p1] canvas')
            await author.click()
            await view.keyboard.press('Tab')
            await view.keyboard.press('End')
            await view.keyboard.press('Shift+Home')
            await view.keyboard.type('Second edition')
            await click('Finished')
            await click('Next')
          })().catch(async error => {
            failure = error
            await view.close().catch(() => {})
          })
        },
      },
      true,
    )
  } finally {
    await interaction
    if (failure) throw failure
  }
  const report = await fs.readFile(path.join(output, 'review.md'), 'utf8')
  assert.match(report, /Finished — reviewer confirmed completion/)
  assert.match(report, /The editor contains Second edition/)
}

fs.mkdtemp(path.join(os.tmpdir(), 'migration-'))
  .then(dir =>
    verify(dir).finally(() => fs.rm(dir, { recursive: true, force: true })),
  )
  .catch(error => {
    console.error(error.stdout || error)
    process.exitCode = 1
  })
