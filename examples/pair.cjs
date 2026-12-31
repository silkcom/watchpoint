const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { review } = require('../packages/playwright')

async function publish(options, human = false) {
  const journey = async ({ author, reader }, stop) => {
    await stop.progress?.('author', 'Opening the draft')
    await author.setContent('<h1>Author</h1><textarea>First edition</textarea>')
    await stop.progress?.('reader', 'Checking the public view before publication')
    await reader.setContent('<h1>Reader</h1><p>Unpublished</p>')
    const article = reader.locator('p')
    assert.equal(await article.innerText(), 'Unpublished')
    await stop({
      id: 'draft',
      title: 'The author has a draft.',
      checks: ['The reader sees Unpublished.'],
      next: human
        ? 'Ask the author for a second edition.'
        : 'Publish the current text.',
    })
    if (human)
      await stop.handoff({
        id: 'edit',
        role: 'author',
        action:
          'Replace the draft in the text box with exactly “Second edition”.',
        next: 'Verify the edit and publish.',
      })
    const text = await author.locator('textarea').inputValue()
    if (human) assert.equal(text, 'Second edition')
    await stop.progress?.('reader', 'Publishing the draft and comparing both views')
    await article.evaluate((node, value) => (node.textContent = value), text)
    assert.equal(await article.textContent(), text)
    await stop({
      id: 'published',
      title: 'The draft is public.',
      checks: [
        ...(human ? ['The editor contains Second edition.'] : []),
        'Reader text matches the author’s draft.',
      ],
      next: 'Close both pages.',
    })
  }
  if (options.headless) {
    if (human || options.previous)
      throw Error('Cannot verify human work or previous findings headlessly')
    const browser = await options.chromium.launch({
      headless: true,
      channel: options.chrome ? 'chrome' : undefined,
      args: ['--use-mock-keychain'],
    })
    try {
      return await journey(
        { author: await browser.newPage(), reader: await browser.newPage() },
        async () => {},
      )
    } finally {
      await browser.close()
    }
  }
  return review(
    {
      ...options,
      source: 'examples/pair.cjs',
      humanRequired: human,
      roles: ['author', 'reader'],
      scenario: 'publish',
      variant: 'draft',
    },
    journey,
  )
}

module.exports = { publish }

async function main() {
  const { chromium } = require(
    require.resolve('playwright', { paths: [process.cwd()] }),
  )

  const args = process.argv.slice(2)
  const chrome = process.env.WP_HEADLESS === '1' && args[0] === '--chrome'
  if (chrome) args.shift()
  const human = args[0] === '--human'
  if (human) args.shift()
  let previous
  if (args.length) {
    if (args.length !== 2 || args[0] !== '--previous')
      throw Error('Invalid arguments')
    if ((await fs.lstat(args[1])).isDirectory()) {
      previous = args[1]
    } else {
      // Older demos accepted a file containing only the findings array.
      previous = {
        scenario: 'publish',
        variant: 'draft',
        directory: path.resolve(path.dirname(args[1])),
        findings: JSON.parse(await fs.readFile(args[1], 'utf8')),
      }
    }
  }

  if (process.env.WP_HEADLESS === '1') {
    await publish({ chromium, headless: true, chrome, previous }, human)
    console.log('Headless publication verified')
    return
  }
  const directory = await fs.mkdtemp(
    path.join(await fs.realpath(os.tmpdir()), 'watchpoint-example-'),
  )
  const output = path.join(directory, 'evidence')
  const profile = path.join(directory, 'profile')
  console.log('Evidence directory', output)
  try {
    await publish({ chromium, output, profile, previous }, human)
  } finally {
    await fs.rm(profile, { recursive: true, force: true })
  }
}
if (require.main === module)
  main().catch(() => {
    console.error('Watchpoint example failed or was interrupted')
    process.exitCode = 1
  })
