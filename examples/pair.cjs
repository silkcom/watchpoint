const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { review } = require('../packages/playwright')

async function main() {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'watchpoint-example-'),
  )
  const output = path.join(directory, 'evidence')
  const profile = path.join(directory, 'profile')
  console.log('Evidence directory', output)
  try {
    await review(
      {
        chromium,
        output,
        profile,
        roles: ['author', 'reader'],
        scenario: 'publish',
        variant: 'draft',
      },
      async ({ author, reader }, stop) => {
        await author.setContent(
          '<h1>Author</h1><textarea>First edition</textarea>',
        )
        await reader.setContent('<h1>Reader</h1><p>Unpublished</p>')
        const article = reader.locator('p')
        assert.equal(await article.innerText(), 'Unpublished')
        await stop({
          id: 'draft',
          title: 'The author has a draft.',
          checks: ['The reader sees Unpublished.'],
          next: 'Publish the current text.',
        })
        const text = await author.locator('textarea').inputValue()
        await article.evaluate(
          (node, value) => (node.textContent = value),
          text,
        )
        assert.equal(await article.textContent(), text)
        await stop({
          id: 'published',
          title: 'The draft is public.',
          checks: ['Reader text matches the author’s draft.'],
          next: 'Close both pages.',
        })
      },
    )
  } finally {
    await fs.rm(profile, { recursive: true, force: true })
  }
}
main().catch(() => {
  console.error('Watchpoint example failed or was interrupted')
  process.exitCode = 1
})
