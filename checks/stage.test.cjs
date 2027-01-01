const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')

test(
  'stage a fresh private kit without local modules or evidence',
  { skip: process.platform !== 'darwin' || process.arch !== 'arm64' },
  async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wp-stage-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    const app = path.join(dir, 'Demo.app')
    const kit = path.join(dir, 'kit')
    await fs.mkdir(path.join(app, 'Contents/MacOS'), { recursive: true })
    await fs.writeFile(path.join(app, 'Contents/MacOS/Watchpoint'), 'stub', {
      mode: 0o700,
    })
    for (const name of ['LICENSE.txt', 'CREDITS.html'])
      await fs.writeFile(path.join(dir, name), 'notice')
    const stage = () =>
      spawnSync('bash', [path.resolve(__dirname, '../stage.sh'), '--with-probe', kit], {
        env: { ...process.env, CEF_SDK: dir, WATCHPOINT_APP: app },
      })
    assert.equal(stage().status, 0)
    assert.notEqual(stage().status, 0)
    assert.equal((await fs.stat(kit)).mode & 0o777, 0o700)
    const skill = path.join(kit, 'skills/watchpoint')
    for (const resource of [
      'SKILL.md', 'references/onboarding.md', 'references/integration.md',
      'references/reviews.md', 'examples/publish.behavior.md', 'examples/publish.spec.cjs',
    ]) {
      assert.deepEqual(
        await fs.readFile(path.join(skill, resource)),
        await fs.readFile(path.join(__dirname, '../skills/watchpoint', resource)),
      )
    }
    const status = spawnSync(process.execPath, [
      path.join(skill, 'scripts/status.cjs'), 'reviews', 'publish.draft', 'publish.spec.cjs',
    ], { cwd: dir, env: {}, encoding: 'utf8' })
    assert.equal(status.status, 0, status.stderr)
    assert.equal(JSON.parse(status.stdout).status, 'new')
    const entries = spawnSync('tar', ['tzf', path.join(kit, 'adapter.tgz')], {
      encoding: 'utf8',
    }).stdout
    assert.match(entries, /package\/LICENSE/)
    assert.doesNotMatch(entries, /node_modules|review.md/)
    for (const file of ['pair.cjs', 'sessions.cjs'])
      assert.match(
        await fs.readFile(path.join(kit, 'examples', file), 'utf8'),
        /@watchpoint\/playwright/,
      )
    const adapter = path.join(__dirname, '../packages/playwright')
    for (const file of await fs.readdir(adapter)) {
      if (!file.endsWith('.cjs')) continue
      assert(entries.split('\n').includes('package/' + file), file)
    }
    const watcher = path.join(kit, 'packages/playwright/watch.cjs')
    const loaded = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', watcher],
      { cwd: dir, env: {}, encoding: 'utf8' })
    assert.equal(loaded.status, 0, loaded.stderr)
  },
)

test('stage a live-only kit without an embedded app or SDK', {
  skip: process.platform === 'win32',
}, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wp-live-stage-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const kit = path.join(dir, 'live')
  const built = spawnSync('bash', [
    path.resolve(__dirname, '../stage.sh'), kit,
  ], { env: { PATH: process.env.PATH }, encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  for (const file of ['cli.cjs', 'adapter.tgz', 'examples/sessions.cjs', 'skills/watchpoint/SKILL.md'])
    await fs.access(path.join(kit, file))
  for (const file of [
    'docs/live-verification.md', 'docs/live-revisions.md', 'docs/live-migration.md',
    'docs/images/live-sessions.png', 'docs/images/watchpoint-review.png',
  ]) {
    assert.deepEqual(await fs.readFile(path.join(kit, file)),
      await fs.readFile(path.resolve(__dirname, '..', file)))
  }
  for (const file of ['probe', 'cef'])
    await assert.rejects(fs.access(path.join(kit, file)), { code: 'ENOENT' })
})
