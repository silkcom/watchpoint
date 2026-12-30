const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

test('reconcile a subset and alternate binding without losing blocked status', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'lists-'))
  t.after(() => fs.rmSync(cwd, { recursive: true }))
  const list = (name, file, title) =>
    fs.writeFileSync(
      path.join(cwd, name),
      'Listing tests:\n  [browser] › ' +
        file +
        ':2:3 › ' +
        title +
        '\nTotal: 1 test in 1 file\n',
    )
  list('main', 'folder/a.js', 'View')
  list('subset', 'a.js', 'View')
  list('matrix', 'b.js', 'Z12.1 sort=asc BLOCKED needs fixture')
  list('other', 'c.js', 'Sort')
  list('alt', 'd.js', 'Z12.1 sort=asc › Sort')
  const run = () =>
    spawnSync(
      process.execPath,
      [
        require.resolve('../inventory.cjs'),
        'out',
        'main',
        'subset',
        'matrix',
        'other',
        'alt',
      ],
      { cwd },
    )
  assert.equal(run().status, 0)
  const file = path.join(cwd, 'out')
  const rows = JSON.parse(fs.readFileSync(file))
  assert.equal(rows.length, 3)
  assert.equal(rows[0].bindings.length, 2)
  assert.deepEqual(
    rows.find((row) => row.key === 'Z12.1').bindings.map((b) => b.blocked),
    [true, false],
  )
  assert.equal(fs.statSync(file).mode & 0o077, 0)
  fs.unlinkSync(file)
  list('alt', 'd.js', 'Z12.2 missing')
  assert.notEqual(run().status, 0)
  assert(!fs.existsSync(file))
})
