#!/usr/bin/env node
const { spawn } = require('node:child_process')
const path = require('node:path')
const [, , separator, command, ...args] = process.argv
if (separator !== '--' || !command) {
  console.error('Usage: node cli.cjs -- command [args...]')
  process.exit(2)
}

const child = spawn(command, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    WP_DESKTOP: path.resolve(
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
