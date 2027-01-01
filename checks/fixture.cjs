const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { EventEmitter } = require('node:events')
const { mock } = require('node:test')
const { panel } = require('./panel.cjs')

// Exercise the adapter and live panel with scripted Playwright pages.
function driver(mocks = mock) {
  const panes = Array.from({ length: 6 }, (_, i) => ({
    url: () => 'about:blank#role' + i,
    isClosed: () => false,
    screenshot: async () => Buffer.from('role' + i),
  }))
  mocks.method(require('../packages/playwright/gallery.cjs'), 'openGallery',
    async ({ browser }) => ({
      view: panel(browser.records),
      records: browser.records,
      name(context, name) { context.name = name },
      ready() {},
      close() {},
    }))
  return {
    panes,
    name: () => 'chromium',
    async launch() {
      const records = new Map()
      return Object.assign(new EventEmitter(), {
        records,
        isConnected: () => true,
        close() {},
        async newContext() {
          return {
            async newPage() {
              const page = panes[records.size]
              const participant = records.size + 1
              records.set('p' + participant, { page, participant, name: this.name, number: 1 })
              return page
            },
            close() {},
          }
        },
      })
    },
  }
}

async function fixture(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'watchpoint-'))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  return {
    chromium: driver(t.mock),
    output: path.join(temp, 'out'),
    scenario: 'publish',
    variant: 'draft',
    attempt: 2,
    roles: ['author', 'reader'],
  }
}

module.exports = { fixture, driver }
