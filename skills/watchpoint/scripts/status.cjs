// Run from the same host directory as the tracked command.
const path = require('node:path')
const [directory, key, source] = process.argv.slice(2)
if (!directory || !key || !source)
  throw Error('Usage: node status.cjs DIRECTORY KEY SOURCE')
const root = process.env.WATCHPOINT || path.resolve(__dirname, '../../..')
const { state } = require(path.resolve(root, 'packages/playwright/approvals.cjs'))
const record = state(directory, key, source)
console.log(JSON.stringify({
  key,
  status: record.status,
  deferred: Boolean(record.deferred),
  request: record.request?.mode,
  ready: Boolean(record.ready),
  approvedAt: record.approval?.at,
  lastRun: record.lastRun,
}))
