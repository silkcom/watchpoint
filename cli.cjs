#!/usr/bin/env node
const { spawn } = require('node:child_process')
const path = require('node:path')
const input = process.argv.slice(2)
const { browserTarget } = require('./packages/playwright/browser.cjs')
const separatorAt = input.indexOf('--')
const option = input.findIndex((arg, index) =>
  index < separatorAt && (arg === '--browser' || arg.startsWith('--browser=')))
let selected
if (option >= 0) {
  const flag = input.splice(option, 1)[0]
  const name = flag === '--browser' ? input.splice(option, 1)[0] : flag.slice(10)
  try {
    selected = browserTarget(name || '')
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
}
if (input[0] === '--watch' && input[1] === '--' && input[2]) {
  require('./packages/playwright/watch.cjs').watch(input[2], input.slice(3), selected)
    .then(code => { process.exitCode = code })
    .catch(error => {
      console.error(error.message)
      process.exitCode = 1
    })
  return
}
const tracked = input[0] === '--review' && input.indexOf('--') >= 4
const tracking = tracked && input.splice(0, 4).slice(1)
const filter = input.indexOf('--automated-only')
const automatedOnly = filter >= 0 && filter < input.indexOf('--')
if (automatedOnly) input.splice(filter, 1)
const live = Boolean(selected) || input[0] === '--live'
if (input[0] === '--live') input.shift()
const headless = input[0] === '--headless'
const continuous = input[0] === '--continuous'
if (live && headless) {
  console.error('Choose --live or --headless')
  process.exit(2)
}
if (headless || continuous) input.shift()
let target
if (
  !continuous &&
  !headless &&
  input[0] === '--target' &&
  [4, 5].includes(input.indexOf('--'))
) {
  const [, scenario, variant, id, count] = input.splice(0, input.indexOf('--'))
  const occurrence = count === undefined ? undefined : Number(count)
  if (
    !scenario ||
    !variant ||
    !/^[\w.-]+$/.test(id) ||
    (count !== undefined &&
      (!Number.isSafeInteger(occurrence) || occurrence < 1))
  ) {
    console.error('Invalid checkpoint target')
    process.exit(2)
  }
  target = JSON.stringify({ scenario, variant, id, occurrence })
}
const [separator, command, ...args] = input
if (separator !== '--' || !command) {
  console.error(
    'Usage: node cli.cjs --watch [--browser NAME] -- command [args...]\n       node cli.cjs [--review directory key source] [--live] [--browser NAME] [--headless|--continuous|--target scenario variant id [occurrence]] [--automated-only] -- command [args...]',
  )
  process.exit(2)
}

const review =
  tracking &&
  !continuous &&
  !automatedOnly &&
  !process.env.WP_VERIFY &&
  !target &&
  !process.env.WP_PREVIOUS &&
  require('./packages/playwright/approvals.cjs').begin(...tracking, headless)
const child = spawn(command, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    WP_REVIEW_SESSION: review ? review.session : undefined,
    WP_HEADLESS: headless ? '1' : undefined,
    WP_TARGET: target,
    WP_AUTOMATED_ONLY: automatedOnly ? '1' : undefined,
    WP_CONTINUOUS: continuous ? '1' : undefined,
    WP_BROWSER: live ? selected?.name ?? 'chromium' : undefined,
    WP_LIVE: live ? '1' : undefined,
    WP_DESKTOP: live ? 'live' : headless
      ? undefined
      : path.resolve(
          __dirname,
          'probe/build/Watchpoint.app/Contents/MacOS/Watchpoint',
        ),
  },
})
child.on('error', () => {
  console.error('Watchpoint could not launch the project command')
  process.exitCode = 127
})
child.on('exit', (code, signal) => {
  if (review) review.finish(!signal && code === 0)
  if (signal) process.kill(process.pid, signal)
  else process.exitCode = code
})
