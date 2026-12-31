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
  const findings = []
  let suffix = ''
  const save = () => replace(file, body + suffix)
  async function replace(file, text) {
    await fs.writeFile(file + '.tmp', text, {
      mode: 0o600,
      flag: 'wx',
    })
    await fs.rename(file + '.tmp', file)
  }
  return {
    async finding({ id, occurrence, note, screenshots }) {
      if (!note?.trim() && !screenshots.length) return
      findings.push({
        id,
        occurrence,
        note: note?.trim() || 'Review screenshot',
        screenshots,
      })
      await replace(
        path.join(output, 'replay.json'),
        JSON.stringify({ scenario, variant, findings }, null, 2) + '\n',
      )
    },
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
