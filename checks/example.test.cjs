const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { fixture } = require('./fixture.cjs')
const { publish } = require('../examples/pair.cjs')

for (const human of [false, true]) {
  test(
    'publishing example with ' + (human ? 'reviewer edit' : 'automatic text'),
    async (t) => {
      const options = await fixture(t)
      const panes = (await options.chromium.connectOverCDP())
        .contexts()[0]
        .pages()
      const article = { textContent: 'Unpublished' }
      for (const page of panes) {
        page.setContent = async () => {}
        page.locator = () => ({
          innerText: async () => article.textContent,
          inputValue: async () => (human ? 'Second edition' : 'First edition'),
          evaluate: async (fn, value) => fn(article, value),
          textContent: async () => article.textContent,
        })
      }
      await publish(options, human)
      assert.equal(
        article.textContent,
        human ? 'Second edition' : 'First edition',
      )
      const report = await fs.readFile(
        path.join(options.output, 'review.md'),
        'utf8',
      )
      assert.equal(report.includes('Finished —'), human)
      assert.match(report, /Reader text matches/)
      assert.doesNotMatch(report, /Opening the draft/)
    },
  )
}

test('headless publishing checks the same text and closes Chromium', async () => {
  let closed = false
  const article = { textContent: 'Unpublished' }
  const browser = {
    newPage: async () => ({
      setContent: async () => {},
      locator: () => ({
        innerText: async () => article.textContent,
        inputValue: async () => 'New draft',
        evaluate: async (fn, value) => fn(article, value),
        textContent: async () => article.textContent,
      }),
    }),
    close: async () => {
      closed = true
    },
  }
  const channels = []
  const chromium = {
    launch: async (options) => {
      assert.ok(options.args.includes('--use-mock-keychain'))
      channels.push(options.channel)
      assert.equal(options.headless, true)
      return browser
    },
  }
  await publish({ chromium, headless: true })
  assert.equal(article.textContent, 'New draft')
  assert.ok(closed)
  article.textContent = 'Unpublished'
  await publish({ chromium, headless: true, chrome: true })
  assert.deepEqual(channels, [undefined, 'chrome'])
  await assert.rejects(publish({ chromium, headless: true }, true), /human/)
})
