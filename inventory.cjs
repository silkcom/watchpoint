const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const [output, main, subset, matrix, extra, ...alternates] =
  process.argv.slice(2)
assert(
  extra,
  'Usage: node inventory.cjs OUTPUT MAIN SUBSET MATRIX EXTRA [ALTERNATE ...]',
)

function listing(file) {
  const text = fs.readFileSync(file, 'utf8')
  const entries = Array.from(
    text.matchAll(/^\s*\[(.+?)\] › (.+?):(\d+):(\d+) › (.+)$/gm),
    ([, project, source, line, column, title]) => ({
      listing: path.basename(file),
      project,
      source,
      line: Number(line),
      column: Number(column),
      title,
      blocked: /\bBLOCKED\b/.test(title),
    }),
  )
  const total = text.match(/^Total: (\d+) tests? in /m)
  assert(
    total && entries.length === Number(total[1]),
    'Incomplete Playwright listing',
  )
  return entries
}

const rows = new Map()
function add(key, binding) {
  assert(!rows.has(key), 'Duplicate journey key')
  rows.set(key, { key, bindings: [binding] })
}
function byTitle(binding) {
  const { project, source, title } = binding
  return [project, source, title].join(' › ')
}
function matrixKey(binding) {
  const key = binding.title.split(' ')[0]
  assert(/^[\w-]+(?:\.\d+)+$/.test(key), 'Missing matrix key')
  return key
}
for (const binding of listing(main)) add(byTitle(binding), binding)
for (const binding of listing(subset)) {
  const matches = [...rows.values()].filter(
    ({ bindings: [item] }) =>
      (item.source === binding.source ||
        item.source.endsWith('/' + binding.source)) &&
      ['project', 'title', 'line', 'column', 'blocked'].every(
        (field) => item[field] === binding[field],
      ),
  )
  assert(
    matches.length === 1 && matches[0].bindings.length === 1,
    'Unexpected subset binding',
  )
  matches[0].bindings.push(binding)
}
for (const binding of listing(matrix)) add(matrixKey(binding), binding)
for (const file of alternates)
  for (const binding of listing(file)) {
    const row = rows.get(matrixKey(binding))
    assert(
      row &&
        row.bindings.length === 1 &&
        row.bindings[0].blocked &&
        row.bindings[0].project === binding.project,
      'Unexpected alternate binding',
    )
    row.bindings.push(binding)
  }
for (const binding of listing(extra)) add(byTitle(binding), binding)
fs.writeFileSync(output, JSON.stringify([...rows.values()]) + '\n', {
  mode: 0o600,
  flag: 'wx',
})
