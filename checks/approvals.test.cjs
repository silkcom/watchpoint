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
  assert.equal(status(), 'failed')
  const repaired = await run(await fixture(t), 'two')
  assert.match(repaired.report, /Decision — approve/)
  repaired.finish(true)
  fs.writeFileSync(source, 'two')
  assert.equal(status(), 'approved')
  const edited = await run(await fixture(t), 'two')
  assert.match(edited.report, /Decision — automatic/)
  edited.finish(true)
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

test('only changed checkpoints require review after unrelated source edits', async (t) => {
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
  fs.writeFileSync(helper, 'updated app')
  fs.writeFileSync(args[2], 'unrelated case edited')
  assert.equal(state(...args).status, 'approved')
  const next = open()
  assert.equal(next.walk.visit('a', 1), true)
  assert.equal(next.walk.visit('b', 2), false)
  next.walk.later()
  next.attempt.finish(true)
  assert.equal(state(...args).status, 'changed')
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
  await review({ ...fresh, outline, description: 'Updated suite summary' }, journey)
  repeat.finish(true)
  assert.doesNotMatch(
    fs.readFileSync(path.join(fresh.output, 'review.md'), 'utf8'),
    /watchpoint.approve/,
  )
  begin(...args, true).finish(true)
  assert.ok(!state(...args).ready)
  fs.writeFileSync(source, 'second')
  begin(...args, true).finish(true)
  assert.ok(!state(...args).ready)
  assert.equal(state(...args).status, 'approved')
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
  assert.equal(state(dir, 'interrupted', __filename).status, 'new')
})

test('review follows test cases, not application builds or shared file edits', async t => {
  const dir = path.dirname((await fixture(t)).output)
  const source = path.join(dir, 'suite.spec.js')
  const app = path.join(dir, 'app.js')
  const args = [dir, 'suite', source]
  const identity = JSON.stringify(['publish', 'draft'])
  const outline = [{ id: 'one', then: 'Draft stays private' }, { id: 'two', revision: 'published' }]
  fs.writeFileSync(source, 'suite')
  fs.writeFileSync(app, 'old app')
  const attempt = begin(...args, false)
  const walk = walkthrough(JSON.parse(attempt.session), identity, outline)
  walk.source(app)
  walk.visit('one', 'draft')
  walk.visit('two', 'published')
  walk.approve()
  attempt.finish(true)
  const approvedAt = state(...args).approval.at

  fs.writeFileSync(app, 'new app')
  fs.writeFileSync(source, 'unrelated case edited')
  const next = begin(...args, false)
  const open = rows => walkthrough(JSON.parse(next.session), identity, rows)
  const same = open([{ ...outline[0], then: 'Draft  stays private', ref: 'new:3' }, outline[1]])
  same.source(app)
  assert.equal(same.preview, false)
  assert.equal(same.visit('one', 'draft'), true)
  assert.equal(same.needsReview, true) // missing second checkpoint
  assert.equal(same.visit('two', 'published'), true)
  assert.equal(same.needsReview, false)
  assert.equal(same.visit('three', 'extra'), false)
  for (const rows of [
    outline.slice(1), [...outline].reverse(), [...outline, { id: 'three' }],
    [{ ...outline[0], then: 'Draft is public' }, outline[1]],
    [outline[0], { ...outline[1], revision: 'scheduled' }],
  ]) assert.equal(open(rows).preview, true)
  next.finish(true)
  assert.equal(state(...args).approval.at, approvedAt)
  assert.equal(state(...args).status, 'approved')
})

test('canceling preserves approval and a test failure takes priority over cancellation or retries', async t => {
  const dir = path.dirname((await fixture(t)).output)
  const args = [dir, 'suite', __filename]
  function open() {
    const run = begin(...args, false)
    const walk = walkthrough(JSON.parse(run.session), 'suite')
    walk.visit('check', 1)
    return { run, walk }
  }
  const initial = open()
  initial.walk.approve()
  initial.run.finish(true)
  begin(...args, true).finish(null)
  const canceled = open()
  canceled.walk.interrupted()
  canceled.run.finish(false)
  assert.equal(state(...args).status, 'approved')
  const broken = open()
  broken.walk.failed()
  broken.walk.interrupted()
  broken.run.finish(true)
  assert.equal(state(...args).status, 'failed')
  begin(...args, true).finish(true)
  assert.equal(state(...args).status, 'failed')
  const retry = open()
  assert.equal(retry.walk.preview, true)
  retry.walk.approve()
  retry.run.finish(true)
  assert.equal(state(...args).status, 'approved')
  begin(...args, true).finish(false)
  assert.equal(state(...args).status, 'failed')
})

test('a gallery approval from before plan tracking survives upgrade and a changed app', async t => {
  const options = await fixture(t)
  const dir = path.dirname(options.output)
  const source = path.join(dir, 'suite.js')
  const app = path.join(dir, 'app.js')
  const args = [dir, 'publish', source]
  const hash = value => require('node:crypto').createHash('sha256').update(value).digest('hex')
  const approval = {
    identity: JSON.stringify(['publish', 'draft', ['author'], ['Author'], 'live', 'old-device']),
    files: { [source]: hash('suite'), [app]: hash('previous') },
    source, steps: [hash(JSON.stringify(['reviewed-check', 'v1']))],
    at: '2025-06-01T00:00:00.000Z',
  }
  fs.writeFileSync(source, 'suite')
  fs.writeFileSync(app, 'current')
  fs.writeFileSync(path.join(dir, hash('publish') + '.json'), JSON.stringify({ approval }))
  const attempt = begin(...args, false)
  const before = process.env.WP_REVIEW_SESSION
  process.env.WP_REVIEW_SESSION = attempt.session
  t.after(() => {
    if (before === undefined) delete process.env.WP_REVIEW_SESSION
    else process.env.WP_REVIEW_SESSION = before
  })
  const step = { id: 'reviewed-check', title: 'Check', revision: 'v1', next: 'Finish' }
  await review({ ...options, sources: [app], outline: [step] }, (_, stop) => stop(step))
  attempt.finish(true)
  const report = fs.readFileSync(path.join(options.output, 'review.md'), 'utf8')
  assert.match(report, /Decision — automatic/)
  assert.doesNotMatch(report, /watchpoint.approve/)
  assert.equal(state(...args).approval.at, approval.at)

  const broken = begin(...args, false)
  process.env.WP_REVIEW_SESSION = broken.session
  const retry = await fixture(t)
  await assert.rejects(review(retry, async (_, stop) => {
    await stop(step)
    throw Error('reader can see the draft')
  }), /reader can see the draft/)
  broken.finish(true) // A runner retry must not mask an observed test failure.
  assert.equal(state(...args).status, 'failed')
})
