// Run directly with WP_VERIFY=1 from a trusted Playwright project.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd()] }),
)
const { review } = require('../packages/playwright')

async function verify() {
  assert.equal(process.env.WP_VERIFY, '1')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'watchpoint-gallery-'))
  const output = path.join(dir, 'out')
  try {
    await review(
      {
        chromium,
        desktop: path.resolve(__dirname, '../probe/build/Watchpoint.app/Contents/MacOS/Watchpoint'),
        live: false,
        output,
        profile: path.join(dir, 'profile'),
        roles: [
          'author',
          'reader',
          { id: 'editor', name: 'Editor, North' },
          'reviewer',
          'publisher',
          'guest',
        ],
      },
      async (pages, stop) => {
        const { author, reader, editor } = pages
        for (const page of Object.values(pages)) page.setDefaultTimeout(5000)
        for (const id of ['reviewer', 'publisher', 'guest'])
          await pages[id].setContent('<h1>' + id + '</h1><input>')
        await reader.setContent('<h1>Reader</h1>')
        await editor.goto('data:text/html,<h1>Editor</h1><input>')
        await author.setContent(
          '<button onclick="window.open(\'about:blank\')">Open</button>',
        )
        await author.locator('button').click()
        await stop({
          id: 'inspect',
          title: 'Focus the editor and return to the gallery',
          checks: [],
          next: 'Type',
        })
        assert.deepEqual(
          (await fs.readdir(output)).filter((f) => f.endsWith('.png')),
          ['inspect-editor.png'],
        )
        assert.ok(
          (await fs.stat(path.join(output, 'inspect-editor.png'))).size > 100,
        )
        await editor.locator('input').click()
        await editor.keyboard.type('resumed')
        assert.equal(await editor.locator('input').inputValue(), 'resumed')
        await pages.guest.locator('input').fill('still live')
        await reader.close()
        await stop({
          id: 'closed',
          title: 'Reader closed',
          checks: [],
          next: 'End',
        })
        assert.equal(
          await pages.guest.locator('input').inputValue(),
          'still live',
        )
        assert.equal(await editor.locator('input').inputValue(), 'resumed')
      },
    )
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
verify().catch((error) => {
  console.error(
    'Role check failed',
    error.name,
    error.message.split('\n')[0].replace(/(ws|http)s?:\/\/\S+/g, '[endpoint]'),
  )
  process.exitCode = 1
})
