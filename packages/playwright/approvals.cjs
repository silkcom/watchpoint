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
  const status = record.failed
    ? 'failed'
    : !approval
    ? 'new'
    : record.deferred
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
    previous: current.status === 'approved' ? current.approval : undefined,
  }
  return {
    session: JSON.stringify(session),
    finish(success) {
      const failed = fs.existsSync(receipt + '.failed')
      const interrupted = success === null || fs.existsSync(receipt + '.interrupted')
      for (const suffix of ['.failed', '.interrupted'])
        fs.rmSync(receipt + suffix, { force: true })
      const reviewed = read(receipt)
      fs.rmSync(receipt, { force: true })
      if (interrupted && !failed) return
      if (failed) success = false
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
        record.deferred &&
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
        record.failed = false
        record.approval = { ...reviewed, source, at: new Date().toISOString() }
      }
      // A passing headless run cannot restore an approval after a failure.
      if (!success) record.failed = true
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
// Older gallery receipts included display names, device settings and a browser
// fingerprint after the scenario and variant. Keep their checkpoint history.
function caseIdentity(identity) {
  if (!identity?.startsWith('[')) return identity
  const fields = JSON.parse(identity)
  return fields.length === 2 || fields[4] === 'live'
    ? JSON.stringify(fields.slice(0, 2)) : identity
}

function walkthrough(session, identity, outline = []) {
  const { previous, source, code, receipt } = session
  const steps = []
  const files = { [source]: code }
  // Compare the declared behavior, never the application or browser environment.
  const normalize = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value
  const plan = hash(JSON.stringify(outline.map(row => [
    row.id, row.occurrence, row.revision ??
      [row.title, row.given, row.when, row.then].map(normalize),
  ])))
  const preview = session.preview || !previous ||
    caseIdentity(previous.identity) !== identity ||
    (previous.plan !== undefined && previous.plan !== plan)
  let changed = preview
  return {
    preview,
    source(ref) {
      const file = ref.split(':')[0]
      files[file] ??= digest(file)
    },
    visit(key, revision) {
      const signature = hash(JSON.stringify([key, revision]))
      const match = !preview && previous.steps[steps.length] === signature
      steps.push(signature)
      if (!match) changed = true
      return match
    },
    get needsReview() {
      return changed || previous.steps.length !== steps.length
    },
    failed() {
      fs.writeFileSync(receipt + '.failed', '', { mode: 0o600 })
    },
    interrupted() {
      fs.writeFileSync(receipt + '.interrupted', '', { mode: 0o600 })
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
        JSON.stringify({ identity, plan, steps, files, noted }),
        {
          flag: 'wx',
          mode: 0o600,
        },
      )
    },
  }
}
module.exports = { state, begin, walkthrough }
