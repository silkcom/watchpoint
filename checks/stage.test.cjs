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
      spawnSync('bash', [path.resolve(__dirname, '../stage.sh'), kit], {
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
    assert.match(
      await fs.readFile(path.join(kit, 'examples/pair.cjs'), 'utf8'),
      /@watchpoint\/playwright/,
    )
  },
)
