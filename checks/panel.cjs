#!/usr/bin/env node
// Stand-in for the desktop process. No browser or live CDP endpoint.
const assert = require('node:assert/strict')
const http = require('node:http')
const { createInterface } = require('node:readline')
const server = http.createServer((_, res) =>
  res.end(
    JSON.stringify(
      process.env.WP_ROLES?.split(',').map(() => ({ type: 'page' })) ?? [
        { type: 'page' },
        { type: 'page' },
      ],
    ),
  ),
)
server.listen(Number(process.env.WP_PORT), '127.0.0.1')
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
  if (event.id === 'third') {
    assert.deepEqual(event.pages, ['author', 'reader', 'editor'])
    assert.equal(process.env.WP_ROLES, 'author,reader,editor')
  } else assert.deepEqual(event.pages, ['author', 'reader'])
  assert.deepEqual(
    [process.env.WP_LEFT, process.env.WP_RIGHT],
    event.pages.slice(0, 2),
  )
  if (event.type === 'progress') {
    assert.equal(event.title, 'author — Checking revision')
    console.log(JSON.stringify({ version: 1, type: 'ack', run, sequence }))
    return
  }
  if (event.id === 'routine') {
    assert.equal(event.type, 'running')
    console.log(JSON.stringify({ version: 1, type: 'ack', run, sequence }))
    return
  }
  assert.equal(event.type, 'checkpoint')
  if (event.id === 'disconnect') process.exit(0)
  const command = { version: 1, type: 'next', run, sequence, note: event.id }
  if (event.id === 'fast') command.type = 'continue'
  if (event.id === 'third') command.selected = [2]
  if (event.id !== 'malformed')
    command.selected ??= []
  console.log(
    JSON.stringify({ ...command, sequence: sequence - 1, note: 'stale' }),
  )
  console.log(JSON.stringify(command))
  console.log(JSON.stringify({ ...command, note: 'duplicate' }))
})
