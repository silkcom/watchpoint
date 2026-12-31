// A project owns its private directory. One exact variant per command.
// The adapter can request approval, but only the runner's clean exit commits it.
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const digest = (file) => hash(fs.readFileSync(file))
const filename = (dir, key) => path.join(dir, hash(key) + '.json')
function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
function state(dir, key, source) {
  const record = read(filename(dir, key)) || {}
  const approval = record.approval
  const changed =
    approval &&
    (record.deferred ||
      source !== approval.source ||
      Object.entries(approval.files).some(
        ([name, value]) => !fs.existsSync(name) || digest(name) !== value,
      ))
  const status = record.failed
    ? 'failed'
    : !approval
    ? 'new'
    : changed
    ? 'changed'
    : 'approved'
  return { status, ...record }
}
function begin(dir, key, source, headless) {
  dir = path.resolve(dir)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = filename(dir, key)
  const current = state(dir, key, source)
  const code = digest(source)
  const receipt = path.join(dir, randomUUID() + '.pending')
  const session = {
    preview: current.status !== 'approved',
    key,
    source,
    code,
    receipt,
    previous: current.deferred ? undefined : current.approval,
  }
  return {
    session: JSON.stringify(session),
    finish(success) {
      const reviewed = read(receipt)
      fs.rmSync(receipt, { force: true })
      const record = read(file) || {}
      if (success && !headless && reviewed) {
        record.request = reviewed.request
        record.noted = Boolean(reviewed.noted)
        record.reviewFiles = reviewed.files
        record.deferred = true
        delete record.ready
      }
      // A verified change can be offered for another human review. Never
      // infer acceptance from the rerun or cycle on an unchanged note.
      if (
        headless &&
        success &&
        record.noted &&
        record.reviewFiles &&
        Object.entries(record.reviewFiles).some(
          ([file, old]) => fs.existsSync(file) && digest(file) !== old,
        )
      )
        record.ready = true
      if (
        success &&
        !headless &&
        reviewed &&
        !reviewed.later &&
        digest(source) === code &&
        Object.entries(reviewed.files).every(
          ([name, value]) => digest(name) === value,
        )
      ) {
        record.deferred = false
        record.approval = { ...reviewed, source, at: new Date().toISOString() }
      }
      record.failed = !success
      record.lastRun = new Date().toISOString()
      const tmp = file + '.' + randomUUID()
      fs.writeFileSync(tmp, JSON.stringify(record) + '\n', {
        flag: 'wx',
        mode: 0o600,
      })
      fs.renameSync(tmp, file)
    },
  }
}
function walkthrough(session, identity) {
  const { previous, source, code, receipt } = session
  const steps = []
  const files = { [source]: code }
  let same =
    previous &&
    previous.identity === identity &&
    previous.files[source] === code
  let changed = !same
  return {
    preview: session.preview,
    source(ref) {
      const file = ref.split(':')[0]
      files[file] ??= digest(file)
      if (
        !file.endsWith('.behavior.md') &&
        previous?.files[file] !== files[file]
      )
        same = false
    },
    visit(key, revision) {
      const signature = hash(JSON.stringify([key, revision]))
      const match = same && previous.steps[steps.length] === signature
      steps.push(signature)
      if (!match) changed = true
      return match
    },
    get needsReview() {
      return (
        changed ||
        previous.steps.length !== steps.length ||
        Object.keys(previous.files).some(
          (name) => previous.files[name] !== files[name],
        )
      )
    },
    later(noted = false, request) {
      fs.writeFileSync(
        receipt,
        JSON.stringify({ later: true, noted, files, request }),
        {
          flag: 'wx',
          mode: 0o600,
        },
      )
    },
    approve(noted = false) {
      fs.writeFileSync(
        receipt,
        JSON.stringify({ identity, steps, files, noted }),
        {
          flag: 'wx',
          mode: 0o600,
        },
      )
    },
  }
}
module.exports = { state, begin, walkthrough }
