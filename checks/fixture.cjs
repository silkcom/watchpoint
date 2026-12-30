const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'watchpoint-'))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  const desktop = path.join(temp, 'desktop')
  await fs.writeFile(
    desktop,
    '#!' +
      process.execPath +
      '\n' +
      (await fs.readFile(require.resolve('./panel.cjs'), 'utf8'))
        .split('\n')
        .slice(1)
        .join('\n'),
    { mode: 0o700 },
  )
  const panes = ['author', 'reader'].map((role) => ({
    url: () => 'about:blank#' + role,
  }))
  const chromium = {
    connectOverCDP: async () => ({
      contexts: () => [{ pages: () => panes }],
      close: async () => {},
    }),
  }
  return {
    desktop,
    chromium,
    output: path.join(temp, 'out'),
    profile: path.join(temp, 'profile'),
    scenario: 'publish',
    variant: 'draft',
    attempt: 2,
    roles: ['author', 'reader'],
  }
}

module.exports = { fixture }
