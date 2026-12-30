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
    },
  )
}
