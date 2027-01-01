const fs = require('node:fs/promises')
const path = require('node:path')

async function privatePath(file, directory = false) {
  if (
    typeof file !== 'string' ||
    !file.startsWith('/') ||
    file.startsWith('//') ||
    path.resolve(file) !== file
  )
    throw Error('Expected private local evidence')
  const stat = await fs.lstat(file)
  if (
    !(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1) ||
    stat.uid !== process.getuid() ||
    stat.mode & 0o077 ||
    (await fs.realpath(file)) !== file
  )
    throw Error('Expected private local evidence')
}

async function priorFindings({ directory, findings }, keyFor, output) {
  if (!Array.isArray(findings) || !findings.length)
    throw Error('Expected previous findings')
  await privatePath(directory, true)
  const file = path.join(directory, 'review.md')
  await privatePath(file)
  const href = path
    .relative(
      (await fs.realpath(path.dirname(output))) + '/' + path.basename(output),
      file,
    )
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29'),
    )
    .join('/')
  const prior = new Map()
  for (const finding of findings) {
    const key = keyFor(finding)
    if (prior.has(key)) throw Error('Duplicate previous finding ' + key)
    const { note, fix } = finding
    if (
      typeof note !== 'string' ||
      !note.trim() ||
      (fix !== undefined && typeof fix !== 'string')
    )
      throw Error('Expected previous note and optional fix text')
    const { screenshots = [] } = finding
    if (!Array.isArray(screenshots)) throw Error('Expected screenshot list')
    for (const name of screenshots) {
      if (
        typeof name !== 'string' ||
        !name.startsWith(key + '-') ||
        !/^[a-zA-Z][\w-]{0,63}\.png$/.test(name.slice(key.length + 1))
      )
        throw Error('Expected private local evidence')
      await privatePath(path.join(directory, name))
    }
    prior.set(key, { note, screenshots: [...screenshots], fix: fix?.trim() || undefined, href })
  }
  return prior
}
async function loadPrevious(directory) {
  await privatePath(directory, true)
  const file = path.join(directory, 'replay.json')
  await privatePath(file)
  const { scenario, variant, findings } = JSON.parse(
    await fs.readFile(file, 'utf8'),
  )
  return { directory, scenario, variant, findings }
}

async function readPreviousImage(directory, name) {
  await privatePath(directory, true)
  if (path.basename(name) !== name || !name.endsWith('.png'))
    throw Error('Expected private local evidence')
  const file = path.join(directory, name)
  await privatePath(file)
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    return await handle.readFile('base64')
  } finally {
    await handle.close()
  }
}

module.exports = { priorFindings, loadPrevious, readPreviousImage }
