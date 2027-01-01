const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { fixture } = require('./fixture.cjs')
const { review } = require('../packages/playwright')
const {
  begin,
  state,
  walkthrough,
} = require('../packages/playwright/approvals.cjs')

test('explicit acceptance waits for a clean exit, then skips only reviewed checkpoints', async (t) => {
  const first = await fixture(t)
  const dir = path.dirname(first.output)
  const source = path.join(dir, 'publish.js')
  fs.writeFileSync(source, 'one')
  const args = [dir, 'publish.draft', source]
  const status = () => state(...args).status
  t.after(() => {
    delete process.env.WP_REVIEW_SESSION
  })
  async function run(options, revision) {
    const attempt = begin(...args, false)
    process.env.WP_REVIEW_SESSION = attempt.session
    await review(options, async (_, stop) =>
      stop({
        id: 'reviewed-check',
        revision,
        title: 'Reader sees publication',
        next: 'Finish',
      }),
    )
    const report = fs.readFileSync(
      path.join(options.output, 'review.md'),
      'utf8',
    )
    return { report, finish: attempt.finish }
  }
  const requested = await run(first, 'one')
  assert.match(requested.report, /Decision — approve/)
  assert.equal(status(), 'new')
  requested.finish(true)
  assert.equal(status(), 'approved')
  assert.equal(state(dir, 'publish.other', source).status, 'new')
  const replay = await run(await fixture(t), 'one')
  assert.match(replay.report, /Decision — automatic/)
  assert.doesNotMatch(replay.report, /watchpoint.approve/)
  replay.finish(true)
  const changed = await run(await fixture(t), 'two')
  assert.match(changed.report, /Decision — approve/)
  changed.finish(false)
  assert.equal(status(), 'failed')
  begin(...args, true).finish(true)
  assert.equal(status(), 'approved')
  fs.writeFileSync(source, 'two')
  assert.equal(status(), 'changed')
})

test('headless, deferred and stale reviews never grant approval', async (t) => {
  const options = await fixture(t)
  const dir = path.dirname(options.output)
  const source = path.join(dir, 'case.js')
  fs.writeFileSync(source, 'first')
  const args = [dir, 'sample', source]
  for (const mode of ['later', 'headless', 'stale']) {
    const attempt = begin(...args, mode === 'headless')
    const walk = walkthrough(JSON.parse(attempt.session), 'example')
    walk.visit('step', 'v1')
    if (mode === 'later') walk.later()
    else walk.approve()
    if (mode === 'stale') fs.writeFileSync(source, 'second')
    attempt.finish(true)
    assert.equal(state(...args).status, 'new')
  }
})

test('review revisions limit stops and changed helper code invalidates approval', async (t) => {
  const dir = path.dirname((await fixture(t)).output)
  const args = [dir, 'case', path.join(dir, 'case.js')]
  const helper = path.join(dir, 'helper.js')
  fs.writeFileSync(args[2], 'suite')
  fs.writeFileSync(helper, 'checks')
  function open() {
    const attempt = begin(...args, false)
    const walk = walkthrough(JSON.parse(attempt.session), 'view')
    walk.source(helper)
    return { attempt, walk }
  }
  const first = open()
  first.walk.visit('a', 1)
  first.walk.visit('b', 1)
  first.walk.approve()
  first.attempt.finish(true)
  const next = open()
  assert.equal(next.walk.visit('a', 1), true)
  assert.equal(next.walk.visit('b', 2), false)
  next.walk.later()
  next.attempt.finish(true)
  assert.equal(state(...args).status, 'changed')
  fs.writeFileSync(helper, 'new checks')
  assert.equal(open().walk.visit('a', 1), false)
})

test('preview covers multiple groups, preserves one plan note and waits for verification', async (t) => {
  const options = await fixture(t)
  const dir = path.dirname(options.output)
  const source = path.join(dir, 'case.js')
  const args = [dir, 'sample', source]
  fs.writeFileSync(source, 'first')
  const attempt = begin(...args, false)
  process.env.WP_REVIEW_SESSION = attempt.session
  t.after(() => {
    delete process.env.WP_REVIEW_SESSION
  })
  const behavior = path.join(dir, 'publish.behavior.md')
  fs.writeFileSync(behavior, 'Publish the draft')
  const outline = ['first', 'second'].map((id) => ({
    id,
    title: id,
    ref: behavior + ':1',
    when: 'When ' + id,
    then: 'Then ' + id,
    next: 'Finish',
  }))
  const journey = async (_, stop) => {
    for (const row of outline) {
      await stop.plan([row])
      await stop(row)
    }
  }
  await review({ ...options, outline }, journey)
  attempt.finish(true)
  const replay = JSON.parse(
    fs.readFileSync(path.join(options.output, 'replay.json')),
  )
  assert.deepEqual(replay.findings, [
    { id: 'first', note: 'first', screenshots: [] },
    { id: 'second', note: 'second', screenshots: [] },
    { id: 'watchpoint.plan', note: 'preview note', screenshots: [] },
  ])
  assert.equal(state(...args).noted, true)
  const repeat = begin(...args, false)
  process.env.WP_REVIEW_SESSION = repeat.session
  const fresh = await fixture(t)
  await review({ ...fresh, outline }, journey)
  repeat.finish(true)
  assert.doesNotMatch(
    fs.readFileSync(path.join(fresh.output, 'review.md'), 'utf8'),
    /watchpoint.approve/,
  )
  begin(...args, true).finish(true)
  assert.ok(!state(...args).ready)
  fs.writeFileSync(source, 'second')
  begin(...args, true).finish(true)
  assert.equal(state(...args).ready, true)
  assert.equal(state(...args).status, 'changed')
})

for (const mode of ['request', 'fixNow'])
  test(
    mode +
      ' saves a plan correction without entering the scenario or approving',
    async (t) => {
      const options = await fixture(t)
      const dir = path.dirname(options.output)
      const source = path.join(dir, 'case.js')
      fs.writeFileSync(source, 'first')
      const args = [dir, 'case', source]
      const attempt = begin(...args, false)
      process.env.WP_REVIEW_SESSION = attempt.session
      if (mode === 'fixNow') process.env.WP_ASSISTED = '1'
      t.after(() => {
        delete process.env.WP_ASSISTED
        delete process.env.WP_REVIEW_SESSION
      })
      const outline = [{ id: 'revision', title: 'Check save' }]
      const result = await review({ ...options, outline }, async () =>
        assert.fail('entered test'),
      )
      assert.equal(result.requested, mode)
      attempt.finish(true)
      const record = state(...args)
      assert.equal(record.status, 'new')
      assert.equal(record.deferred, true)
      assert.deepEqual(record.request, { mode, output: options.output })
      const report = fs.readFileSync(
        path.join(options.output, 'review.md'),
        'utf8',
      )
      assert.match(report, /Please add persistence/)
      assert.doesNotMatch(report, /Scenario complete/)
      begin(...args, true).finish(true)
      assert.ok(!state(...args).ready)
      fs.writeFileSync(source, 'updated')
      begin(...args, true).finish(false)
      assert.ok(!state(...args).ready)
      begin(...args, true).finish(true)
      assert.equal(state(...args).ready, true)
    },
  )

test('closing a plan preserves the latest draft without starting the test', async t => {
  const options = await fixture(t)
  const dir = path.dirname(options.output)
  const attempt = begin(dir, 'interrupted', __filename, false)
  const before = process.env.WP_REVIEW_SESSION
  process.env.WP_REVIEW_SESSION = attempt.session
  t.after(() => {
    if (before === undefined) delete process.env.WP_REVIEW_SESSION
    else process.env.WP_REVIEW_SESSION = before
  })
  const outline = [{ id: 'interrupt', title: 'First' }, { id: 'next', title: 'Second' }]
  await assert.rejects(review({ ...options, outline }, assert.fail), /Review interrupted/)
  attempt.finish(false)
  const file = path.join(options.output, 'plan-notes.json')
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { note: 'Cover both users' })
  assert.equal(fs.statSync(file).mode & 0o077, 0)
  assert.equal(state(dir, 'interrupted', __filename).status, 'failed')
})
