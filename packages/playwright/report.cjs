const fs = require('node:fs/promises')
const path = require('node:path')

function noteBlock(note) {
  return note ? '\n    ' + note.replace(/\r\n?|\n/g, '\n    ') + '\n' : ''
}

async function report(output, { scenario, variant, attempt, run }, source) {
  const file = path.join(output, 'review.md')
  let body = `# Watchpoint review

Scenario ${scenario} · Variant ${variant} · Attempt ${attempt}
Source ${source} · Run ${run}

Unfinished unless marked complete below.
`
  await fs.writeFile(file, body, { mode: 0o600, flag: 'wx' })
  // Replace the draft atomically so an interruption leaves the last snapshot readable.
  let suffix = ''
  async function save() {
    await fs.writeFile(file + '.tmp', body + suffix, {
      mode: 0o600,
      flag: 'wx',
    })
    await fs.rename(file + '.tmp', file)
  }
  return {
    draft: (note) => {
      suffix = '\nDraft\n' + noteBlock(note)
      return save()
    },
    async append(text) {
      body += text
      await save()
    },
    decision: (result) => {
      suffix = ''
      body +=
        '\nDecision — ' +
        (result.type || 'automatic') +
        '\n' +
        noteBlock(result.note)
      return save()
    },
  }
}

module.exports = { report }
