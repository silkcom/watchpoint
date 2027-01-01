const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')

function panel(records) {
  const activity = []
  let sequence = 0, run
  const view = new EventEmitter()
  view.addStyleTag = async () => {}
  view.exposeFunction = (name, fn) => { view[name] = fn }
  view.isClosed = () => false
  view.evaluate = async (_, { event }) => {
    if (!event) return // Initial panel installation
    assert.equal(event.version, 1)
    assert.equal(event.sequence, ++sequence)
    assert(event.run)
    run ??= event.run
    assert.equal(event.run, run)
    assert.deepEqual([event.scenario, event.variant, event.attempt], ['publish', 'draft', 2])
    const labels = event.id === 'many'
      ? ['Owner, East', 'Guest 🐈', 'Review', 'Billing', 'QA', 'Support']
      : event.pages
    assert.deepEqual([...records.values()].map(r => r.name), labels)

    const reply = (type, note = '', selected = []) => ({ type, note, selected })
    if (event.type === 'progress') {
      activity.push(event.title)
      return reply('ack')
    }
    if (event.id === 'watchpoint.plan') {
      if (event.outline[0].key === 'interrupt') {
        view.saveReview('First draft')
        view.saveReview('Cover both users')
        view.emit('close')
        return
      }
      if (event.outline[0].key === 'revision') {
        assert.equal(event.canRequest, true)
        view.saveReview('Please add persistence')
        return reply(event.assisted ? 'fixNow' : 'request')
      }
      assert.deepEqual(event.outline.map(row => row.key), ['first', 'second'])
      view.saveReview('preview note')
      return reply('next')
    }
    if (event.type === 'approval') {
      assert.equal(event.id, 'watchpoint.approve')
      return reply('approve')
    }
    const expected = {
      view: ['author — Checking revision'],
      draft: [
        'author — Opening the draft',
        'reader — Checking the public view before publication',
      ],
      published: ['reader — Publishing the draft and comparing both views'],
    }
    assert.deepEqual(activity.splice(0), expected[event.id] || [])
    if ((['reviewed-check', 'first', 'second'].includes(event.id) && event.type === 'running') ||
      ['routine', 'inserted'].includes(event.id) ||
      (event.id === 'loop' && event.occurrence === 1)) {
      assert.equal(event.type, 'running')
      return reply('ack')
    }
    if (event.id === 'approval' || event.id === 'edit') {
      assert.equal(event.type, 'handoff')
      assert.match(event.title, event.id === 'edit'
        ? /author — Replace.*Second edition/ : /reader — Click Approve until green/)
      await delay(500)
      return reply('finished', 'optional comment')
    }
    if (event.type === 'failure' || event.id === 'abort') {
      const fatal = event.type === 'failure'
      if (fatal) assert.match(event.title, /cannot resume/)
      return reply(fatal ? 'skip' : 'end', 'investigate ' + event.id, event.checks.length ? [] : ['p1'])
    }
    if (event.id === 'repair') {
      assert.equal(event.type, 'recovery')
      return reply('next', 'repaired manually')
    }
    assert.equal(event.type, 'checkpoint')
    if (event.id === 'typing') {
      view.saveReview('old text')
      view.saveReview('new text')
    }
    if (['typing', 'disconnect'].includes(event.id)) view.emit('close')
    if (event.id === 'loss') setImmediate(() => { view.isClosed = () => true })
    if (event.id === 'malformed') return { type: 'next' }
    if (event.id === 'invalid') return reply('finished')
    const command = reply(event.id === 'fast' ? 'continue' : 'next', event.id)
    if (event.id === 'old') {
      assert.deepEqual(event.previous.screenshots, ['old-author.png'])
      assert.equal(event.previous.note, 'badge absent')
      assert.equal(event.previous.fix, 'restored badge')
      command.broken = true
    }
    if (event.id === 'later') {
      assert.equal(event.previous.note, 'too small')
      assert.equal(event.previous.fix, undefined)
    }
    if (event.id === 'third') command.selected = ['p3']
    if (event.id === 'both') command.selected = ['p1', 'p2']
    return command
  }
  return view
}

module.exports = { panel }
