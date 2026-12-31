const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { review } = require('../packages/playwright')
const { fixture } = require('./fixture.cjs')

async function prior(t) {
  const options = await fixture(t)
  const directory = await fs.realpath(path.dirname(options.output))
  await fs.writeFile(path.join(directory, 'review.md'), 'original', {
    mode: 0o600,
  })
  options.previous = {
    directory,
    scenario: 'publish',
    variant: 'draft',
    findings: [
      { id: 'old', note: 'badge absent', fix: 'restored badge' },
      { id: 'later', note: 'too small' },
    ],
  }
  return options
}
const read = (options) =>
  fs.readFile(path.join(options.output, 'review.md'), 'utf8')

test('return to notes through intervening steps and link a follow-up', async (t) => {
  const options = await prior(t)
  await fs.writeFile(
    path.join(options.previous.directory, 'old-author.png'),
    'placeholder',
    { mode: 0o600 },
  )
  options.previous.findings[0].screenshots = ['old-author.png']
  await review(options, async (_, stop) => {
    for (const id of ['inserted', 'old', 'routine', 'later'])
      await stop({ id, title: 'Review', next: 'Proceed' })
  })
  const report = await read(options)
  assert.match(report, /Still broken.*old.*\(\.\.\/review.md\)/)
  assert.match(report, /too small/)
  assert.equal(
    await fs.readFile(
      path.join(options.previous.directory, 'review.md'),
      'utf8',
    ),
    'original',
  )
})

test('only named private screenshots can accompany a finding', async (t) => {
  const options = await prior(t)
  const { directory, findings } = options.previous
  await fs.symlink('review.md', path.join(directory, 'old-reader.png'))
  for (const name of [
    'https://example.invalid/old-reader.png',
    '../old-reader.png',
    'old-reader.png',
  ]) {
    findings[0].screenshots = [name]
    await assert.rejects(
      review(options, () => assert.fail()),
      /private local evidence/,
    )
  }
})
test('duplicate and missing findings fail explicitly', async (t) => {
  const options = await prior(t)
  const { findings } = options.previous
  findings.push(findings[0])
  await assert.rejects(
    review(options, () => {}),
    /Duplicate previous/,
  )
  findings.pop()
  await assert.rejects(
    review(options, () => {}),
    /Missing findings old, later/,
  )
  assert.match(await read(options), /Missing findings old, later/)
})

test('saved decisions replay by scenario, variant and occurrence from a private report folder', async (t) => {
  const options = await fixture(t)
  const checkpoint = {
    id: 'first',
    occurrence: 2,
    title: 'Inspect',
    next: 'Proceed',
  }
  await review(options, async (_, stop) => stop(checkpoint))
  const directory = await fs.realpath(options.output)
  const file = path.join(directory, 'replay.json')
  const saved = await fs.readFile(file, 'utf8')
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600)
  assert.deepEqual(JSON.parse(saved), {
    scenario: 'publish',
    variant: 'draft',
    findings: [{ id: 'first', occurrence: 2, note: 'first', screenshots: [] }],
  })
  const repeat = await fixture(t)
  repeat.previous = directory
  await review(repeat, async (_, stop) => {
    await stop({ id: 'inserted', title: 'Earlier', next: 'Inspect' })
    await stop(checkpoint)
  })
  assert.match(await read(repeat), /Previous.*first/is)
  assert.equal(await fs.readFile(file, 'utf8'), saved)
  await assert.rejects(
    review({ ...repeat, variant: 'wrong' }, assert.fail),
    /conflicting/,
  )
  await fs.chmod(file, 0o644)
  await assert.rejects(review(repeat, assert.fail), /private local evidence/)
})
