#!/usr/bin/env node
// Stand-in for the desktop process. No browser or live CDP endpoint.
const assert = require('node:assert/strict')
const http = require('node:http')
const { createInterface } = require('node:readline')
const server = http.createServer((_, res) =>
  res.end(
    JSON.stringify(
      process.env.WP_ROLES.split('\n').map(() => ({ type: 'page' })),
    ),
  ),
)
server.listen(Number(process.env.WP_PORT), '127.0.0.1')
const activity = []
let sequence = 0,
  run
const input = createInterface({ input: process.stdin })
input.on('close', () => server.close())
input.on('line', (line) => {
  const event = JSON.parse(line)
  assert.equal(event.version, 1)

  assert.equal(event.sequence, ++sequence)
  assert(event.run)
  run ??= event.run
  assert.equal(event.run, run)
  assert.deepEqual(
    [event.scenario, event.variant, event.attempt],
    ['publish', 'draft', 2],
  )
  const labels =
    event.id === 'many'
      ? ['Owner, East', 'Guest 🐈', 'Review', 'Billing', 'QA', 'Support']
      : event.pages
  assert.deepEqual(process.env.WP_ROLES.split('\n'), labels)
  assert.equal(process.env.WP_LEFT, undefined)
  assert.equal(process.env.WP_RIGHT, undefined)
  if (event.type === 'progress') {
    activity.push(event.title)
    console.log(JSON.stringify({ version: 1, type: 'ack', run, sequence }))
    return
  }
  if (event.id === 'watchpoint.plan') {
    if (event.outline[0].key === 'revision') {
      assert.equal(event.canRequest, true)
      require('node:fs').writeFileSync(
        process.env.WP_PLAN_NOTES,
        JSON.stringify({ revision: 'Please add persistence' }),
      )
      console.log(
        JSON.stringify({
          version: 1,
          run,
          sequence,
          type: event.assisted ? 'fixNow' : 'request',
          note: '',
          selected: [],
        }),
      )
      return
    }
    assert.deepEqual(
      event.outline.map((row) => row.key),
      ['first', 'second'],
    )
    require('node:fs').writeFileSync(
      process.env.WP_PLAN_NOTES,
      JSON.stringify({ second: 'preview note' }),
      { flag: 'wx' },
    )
  }
  if (event.type === 'approval') {
    assert.equal(event.id, 'watchpoint.approve')
    console.log(
      JSON.stringify({
        version: 1,
        run,
        sequence,
        type: 'approve',
        note: '',
        selected: [],
      }),
    )
    return
  }
  const expected = {
    view: ['author — Checking revision'],
    draft: [
      'author — Opening the draft',
      'reader — Checking the public view before publication',
    ],
    published: ['reader — Publishing the draft and comparing both views'],
  }
  assert.deepEqual(activity.splice(0), expected[event.id] || [])
  if (
    (['reviewed-check', 'first', 'second'].includes(event.id) &&
      event.type === 'running') ||
    event.id === 'routine' ||
    event.id === 'inserted' ||
    (event.id === 'loop' && event.occurrence === 1)
  ) {
    assert.equal(event.type, 'running')
    console.log(JSON.stringify({ version: 1, type: 'ack', run, sequence }))
    return
  }
  if (event.id === 'approval' || event.id === 'edit') {
    assert.equal(event.type, 'handoff')
    assert.match(
      event.title,
      event.id === 'edit'
        ? /author — Replace.*Second edition/
        : /reader — Click Approve until green/,
    )
    setTimeout(
      () =>
        console.log(
          JSON.stringify({
            version: 1,
            type: 'finished',
            run,
            sequence,
            note: 'optional comment',
            selected: [],
          }),
        ),
      500,
    )
    return
  }
  if (event.type === 'failure' || event.id === 'abort') {
    const fatal = event.type === 'failure'
    if (fatal) assert.match(event.title, /cannot resume/)
    console.log(
      JSON.stringify({
        version: 1,
        run,
        sequence,
        type: fatal ? 'skip' : 'end',
        note: 'investigate ' + event.id,
        selected: event.checks.length ? [] : [0],
      }),
    )
    return
  }
  if (event.id === 'repair') {
    assert.equal(event.type, 'recovery')
    console.log(
      JSON.stringify({
        version: 1,
        run,
        sequence,
        type: 'next',
        note: 'repaired manually',
        selected: [],
      }),
    )
    return
  }
  assert.equal(event.type, 'checkpoint')
  if (event.id === 'disconnect') process.exit(0)
  const command = { version: 1, type: 'next', run, sequence, note: event.id }
  if (event.id === 'staleRun')
    console.log(
      JSON.stringify({
        ...command,
        run: 'old-run',
        type: 'finished',
        selected: [],
      }),
    )
  if (event.id === 'worker')
    require('node:fs').writeFileSync(
      require('node:path').join(process.env.WP_PROFILE, 'panel.pid'),
      String(process.pid),
    )
  if (event.id === 'typing') {
    for (const note of ['old text', 'new text'])
      console.log(
        JSON.stringify({ ...command, type: 'draft', note, selected: [] }),
      )
    input.close()
    process.stdin.destroy()
    return
  }
  if (event.id === 'old') {
    assert.deepEqual(event.previous.screenshots, ['old-author.png'])
    assert.equal(event.previous.note, 'badge absent')
    assert.equal(event.previous.fix, 'restored badge')
    command.broken = true
  }
  if (event.id === 'later') {
    assert.equal(event.previous.note, 'too small')
    assert.equal(event.previous.fix, undefined)
  }
  if (event.id === 'fast') command.type = 'continue'
  if (event.id === 'third') command.selected = [2]
  if (event.id === 'both') command.selected = [0, 1]
  if (event.id !== 'malformed') command.selected ??= []
  console.log(
    JSON.stringify({ ...command, sequence: sequence - 1, note: 'stale' }),
  )
  console.log(JSON.stringify(command))
  if (event.id === 'loss') process.exit(0)
  console.log(JSON.stringify({ ...command, note: 'duplicate' }))
})
