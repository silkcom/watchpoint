#!/usr/bin/env node
const { spawn } = require('node:child_process')
const path = require('node:path')
const input = process.argv.slice(2)
const automatedOnly =
  input[0] === '--automated-only' ||
  (input[1] === '--automated-only' && input[0] !== '--')
if (automatedOnly) input.splice(input.indexOf('--automated-only'), 1)
const headless = input[0] === '--headless'
const continuous = input[0] === '--continuous'
if (headless || continuous) input.shift()
const [separator, command, ...args] = input
if (separator !== '--' || !command) {
  console.error(
    'Usage: node cli.cjs [--headless|--continuous] [--automated-only] -- command [args...]',
  )
  process.exit(2)
}

const child = spawn(command, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    WP_AUTOMATED_ONLY: automatedOnly ? '1' : undefined,
    WP_CONTINUOUS: continuous ? '1' : undefined,
    WP_DESKTOP: headless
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
  if (signal) process.kill(process.pid, signal)
  else process.exitCode = code
})
