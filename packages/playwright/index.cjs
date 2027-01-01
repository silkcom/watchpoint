const { priorFindings, loadPrevious } = require('./previous.cjs')
const { report } = require('./report.cjs')
const { assertions } = require('./evidence.cjs')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { walkthrough, liveIdentity } = require('./approvals.cjs')
const { browserTarget } = require('./browser.cjs')
const { openEmbedded } = require('./embedded.cjs')

const reserved = new Set(['watchpoint.approve', 'watchpoint.plan', 'watchpoint.final'])

function checkpointKey({ id, occurrence }) {
  if (typeof id !== 'string' || !/^[\w.-]+$/.test(id))
    throw Error('Invalid checkpoint')
  if (occurrence === undefined) return id
  if (!Number.isSafeInteger(occurrence) || occurrence < 1)
    throw Error('Invalid occurrence')
  return id + '@' + occurrence
}

async function review(
  {
    target = process.env.WP_TARGET && JSON.parse(process.env.WP_TARGET),
    previous,
    humanRequired = false,
    testInfo,
    onDecision,
    playwright,
    chromium = playwright?.chromium,
    browserName,
    browserChannel = testInfo?.project?.use?.channel,
    expect,
    output,
    profile,
    desktop,
    live = process.env.WP_LIVE === '1' ||
      (desktop === undefined && process.env.WP_HEADLESS !== '1'),
    browser,
    browserRevision,
    attach = false,
    contextOptions = {},
    viewerHeadless = false,
    onViewer,
    scenario = 'default',
    source = scenario,
    outline = [],
    sources = [],
    variant = 'default',
    attempt = 1,
    roles = ['Browser'],
  },
  run,
) {
  const destination = target && checkpointKey(target)
  if (target && (scenario !== target.scenario || variant !== target.variant))
    throw Error('Unreachable target in this scenario or variant')
  if (humanRequired && process.env.WP_AUTOMATED_ONLY === '1') {
    console.error('Excluded human-required scenario', scenario, variant)
    return { excluded: true }
  }
  if (!live && (attach || browser || browserName || Object.keys(contextOptions).length))
    throw Error('Playwright contexts require live review')
  const selection = live && browserTarget(browserName ?? process.env.WP_BROWSER ??
    browserChannel ?? browser?.browserType().name())
  if (live && process.env.WP_BROWSER && selection.name !== process.env.WP_BROWSER)
    throw Error('Browser selection conflicts with the Watchpoint run')
  if (live && browser && (browser.browserType().name() !== selection.engine ||
      browserChannel !== selection.channel))
    throw Error('Expected a matching ' + selection.label + ' browser fixture and channel')
  if (live && process.env.WP_VERIFY)
    throw Error('WP_VERIFY belongs to the embedded desktop only')
  if (humanRequired && !live && !desktop)
    throw Error('Unverified human work in headless run')
  if (!live && (!desktop || !path.isAbsolute(desktop)))
    throw Error('Launch through Watchpoint')
  if (!Array.isArray(roles) || !roles.length)
    throw Error('Expected at least one role')
  const ids = roles.map((role) => (typeof role === 'string' ? role : role?.id))
  const names = roles.map((role) =>
    typeof role === 'string' ? role : role?.name,
  )
  if (
    new Set(ids).size !== ids.length ||
    ids.some(
      (id) => typeof id !== 'string' || !/^[a-zA-Z][\w-]{0,63}$/.test(id),
    )
  )
    throw Error('Expected distinct role IDs')
  if (
    new Set(names).size !== names.length ||
    names.some(
      (name) =>
        typeof name !== 'string' || !name.trim() || /[\x00-\x1f]/.test(name),
    )
  )
    throw Error('Expected distinct single-line role names')
  if (
    ![scenario, variant].every((id) => typeof id === 'string' && id.length) ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1
  )
    throw Error('Invalid scenario identity')
  if (typeof previous === 'string') previous = await loadPrevious(previous)
  if (
    previous &&
    (target || scenario !== previous.scenario || variant !== previous.variant)
  )
    throw Error('Unreachable or conflicting previous findings')
  const prior = previous
    ? await priorFindings(previous, checkpointKey, output)
    : new Map()
  const identity = {
    version: 1,
    type: 'checkpoint',
    run: randomUUID(),
    scenario,
    variant,
    attempt,
    pages: ids,
    ...(live && { browser: selection.label }),
  }
  const approval =
    process.env.WP_REVIEW_SESSION &&
    !target &&
    !previous &&
    process.env.WP_VERIFY !== '1'
      ? walkthrough(
          JSON.parse(process.env.WP_REVIEW_SESSION),
          JSON.stringify([
            scenario, variant, ids, names,
            ...(live ? ['live', liveIdentity(ids, {
              browser, attach, browserRevision, contextOptions, browserName: selection.name,
            })] : []),
          ]),
        )
      : null
  const assisted = process.env.WP_ASSISTED === '1'
  let request,
    decision,
    incomplete = false,
    lastActivity,
    expected
  await fs.mkdir(output, { mode: 0o700 })
  await fs.mkdir(profile, { mode: 0o700 })
  const planNotes = path.resolve(output, 'plan-notes.json')
  const planFile = path.resolve(output, 'outline.json')
  const preview = approval?.preview
  const planned = new Map()
  function trackReferences(steps) {
    if (approval) for (const { ref } of steps) if (ref) approval.source(ref)
  }
  function rowsOf(steps) {
    return steps.map(({ id, occurrence, title, given, when, then }) => {
      const key = checkpointKey({ id, occurrence })
      if (live && reserved.has(id)) throw Error('Reserved checkpoint: ' + id)
      if (planned.has(key)) throw Error('Duplicate outline step: ' + key)
      planned.set(key, { id, occurrence })
      return { key, title, given, when, then }
    })
  }
  if (approval) for (const file of sources) approval.source(file)
  trackReferences(outline)
  const initial = preview ? rowsOf(outline) : []
  if (initial.length)
    await fs.writeFile(planFile, JSON.stringify(initial), {
      mode: 0o600,
      flag: 'wx',
    })
  const session = live
    ? await require('./live.cjs').openLive({
        chromium, playwright, selection, browser, attach, contextOptions, viewerHeadless, onViewer,
        ids, names, planNotes, previous,
        outline: outline.map(({ id, occurrence, title, given, when, then }) =>
          ({ key: checkpointKey({ id, occurrence }), title, given, when, then })),
      })
    : await openEmbedded({
        desktop, chromium, profile, names, planNotes, initial, planFile, previous, identity,
      })
  let log, failed = false
  try {
    const { pages } = session
    log = await report(output, identity, source)
    let seeking = !!target
    const seen = new Set()
    const pending = []
    let sequence = 0
    let continuous = process.env.WP_CONTINUOUS === '1'
    async function send(
      type,
      { id, occurrence, title, checks, next, previous, outline },
    ) {
      const canRequest = Boolean(
        outline && initial.length && !started && id === 'watchpoint.plan',
      )
      const choices = canRequest
        ? ['next', 'request', ...(assisted ? ['fixNow'] : [])]
        : {
            approval: ['approve', 'later'],
            failure: ['skip', 'end'],
            recovery: ['next', 'skip', 'end'],
            handoff: ['finished'],
          }[type] ?? ['next', 'continue']
      sequence++
      const event = {
        ...identity,
        outline,
        canRequest: canRequest || undefined,
        assisted: (canRequest && assisted) || undefined,
        previous, type, sequence, occurrence, id, title, checks, next,
      }
      const result = await session.send(event, choices, log.draft)
      if ((type === 'progress' || type === 'running') && result.type === 'ack')
        return type === 'running' ? { selected: [], note: '' } : undefined
      if (!choices.includes(result.type)) throw Error('Unsupported review decision')
      if (type !== 'handoff') continuous = result.type === 'continue'
      return result
    }
    function describe(role, text) {
      if (
        !identity.pages.includes(role) ||
        typeof text !== 'string' ||
        !text.trim()
      )
        throw Error('Expected role and description')
      return names[ids.indexOf(role)] + ' — ' + text
    }
    // Never open another prompt after a protocol or persistence error.
    let inStop = false
    async function stop(options, failure) {
      inStop = true
      const decision = await inspect(options, failure)
      expected = undefined
      inStop = false
      return decision
    }
    async function inspect(
      {
        id,
        occurrence,
        title,
        checks = [],
        next,
        lookFor,
        required,
        handoff,
        revision,
      },
      failure,
    ) {
      const key = checkpointKey({ id, occurrence })
      if (handoff && !humanRequired) throw Error('Undeclared human work')
      if (!failure && (live ? reserved.has(id) : id === 'watchpoint.final' || id === 'watchpoint.approve'))
        throw Error('Invalid checkpoint')
      if (
        seen.has(key) ||
        ((prior.has(id) || (target?.id === id && !target.occurrence)) &&
          occurrence)
      ) {
        await log.append(
          '\nAmbiguous target or duplicate checkpoint ' + key + '\n',
        )
        throw Error('Ambiguous target or duplicate checkpoint')
      }
      if (
        ![title, next].every(
          (text) => typeof text === 'string' && text.trim(),
        ) ||
        !Array.isArray(checks) ||
        checks.some((text) => typeof text !== 'string')
      )
        throw Error('Invalid checkpoint description')
      const matched =
        (!failure || failure === 'final') &&
        approval?.visit(key, revision ?? title)
      seen.add(key)
      const finding = prior.get(key)
      if (finding || (seeking && destination === key)) {
        seeking = false
        continuous = false
      }
      if (attempt > 1) title += ' (Retry ' + (attempt - 1) + ')'
      checks = [...pending.splice(0), ...checks]
      if (lookFor) checks.push('Look for — ' + lookFor)
      if (checks.some((check) => /^(FAIL|SKIP) /.test(check))) incomplete = true
      const type =
        (failure !== 'final' && failure) ||
        (handoff
          ? 'handoff'
          : !finding &&
            (seeking || prior.size || continuous || matched) &&
            !required &&
            !checks.some((check) => check.startsWith('FAIL '))
          ? 'running'
          : 'checkpoint')
      await log.append(
        '\n' +
          new Date().toISOString() +
          '\n\n## ' +
          key +
          ' — ' +
          title +
          '\n\n' +
          checks.map((s) => '- ' + s).join('\n') +
          '\n\nNext — ' +
          next +
          '\n',
      )
      if (finding) {
        const quote = (text) => '    ' + text.replace(/\r\n?|\n/g, '\n    ')
        await log.append(
          '\nPrevious note\n\n' +
            quote(finding.note) +
            '\n' +
            (finding.fix
              ? '\nSupplied fix\n\n' + quote(finding.fix) + '\n'
              : ''),
        )
      }
      // An unattended smoke run cannot repair a failed action. Retain the
      // failure checkpoint and propagate the original error without hanging.
      if (
        process.env.WP_VERIFY === '1' &&
        ['failure', 'recovery'].includes(type)
      ) {
        await log.append('\nVerification stopped on failure.\n')
        return 'end'
      }
      const timeout = type !== 'running' && testInfo?.timeout
      const started = performance.now()
      if (timeout) testInfo.setTimeout(0)
      let result
      try {
        result = await send(type, {
          id,
          occurrence,
          title,
          checks,
          next,
          previous: finding,
        })
      } finally {
        if (timeout)
          testInfo.setTimeout(timeout + Math.ceil(performance.now() - started))
      }
      if (type === 'approval') decision = result.type
      const captures = session.captures(result.selected)
      await log.decision(result)
      if (finding) {
        if (result.broken)
          await log.append(
            '\nStill broken — [' + key + '](' + finding.href + ')\n',
          )
        prior.delete(key)
      }
      if (handoff)
        await log.append('\nFinished — reviewer confirmed completion.\n')
      const screenshots = []
      for (const { role, record, capture, closed } of captures) {
        if (record) {
          const label = String(record.name).replace(/[\r\n]/g, ' ')
          await log.append(
            '\n    ' + label + ' · ' + record.participant +
            ' · Page ' + record.number + ' · ' + role + '\n',
          )
        }
        const name = key + '-' + role + '.png'
        try {
          await fs.writeFile(path.join(output, name), await capture(), {
            mode: 0o600, flag: 'wx',
          })
        } catch {
          const warning = 'Capture failed for ' + role + (closed?.() ? ' — page closed' : '')
          console.warn(warning)
          await log.append('\n' + warning + '\n')
          continue
        }
        screenshots.push(name)
        await log.append('\n![' + role + '](' + name + ')\n')
      }
      await log.finding({
        id,
        occurrence,
        screenshots,
        note:
          result.broken && !result.note?.trim() ? finding.note : result.note,
      })
      if (result.type === 'skip' || result.type === 'end') {
        await onDecision?.(result.type)
        return result.type
      }
    }
    let recovered,
      terminating = false
    stop.recover = async ({ id, occurrence, title, next }, action) => {
      const key = checkpointKey({ id, occurrence })
      if (id === 'watchpoint.final' || (live && reserved.has(id)) || seen.has(key))
        throw Error('Invalid or duplicate recovery checkpoint')
      if (
        typeof action !== 'function' ||
        ![title, next].every((text) => typeof text === 'string' && text.trim())
      )
        throw Error('Invalid recoverable action')
      try {
        await action()
      } catch (error) {
        recovered ??= { error }
        terminating = true
        try {
          if (
            await stop(
              { id, occurrence, title: 'FAIL — ' + title, next },
              'recovery',
            )
          )
            throw error
        } catch (reviewError) {
          if (reviewError !== error) console.warn('Failure review interrupted')
          throw error
        }
        terminating = false
      }
    }
    stop.handoff = async ({ id, occurrence, role, action, next }) => {
      await stop({
        id,
        occurrence,
        title: describe(role, action),
        next,
        handoff: true,
      })
    }
    let started = false,
      cursor = 0
    stop.plan = async (steps) => {
      trackReferences(steps)
      if (!preview) return
      if (initial.length) {
        for (const step of steps) {
          const plannedStep = initial[cursor++]
          if (
            !plannedStep ||
            plannedStep.key !== checkpointKey(step) ||
            ['title', 'when', 'then', 'given'].some(
              (field) => plannedStep[field] !== step[field],
            )
          )
            throw Error('Review outline differs at ' + step.id)
        }
      }
      const additions = rowsOf(
        steps.filter((step) => !planned.has(checkpointKey(step))),
      )
      if (started && !additions.length) return
      const rows = started ? additions : [...initial, ...additions]
      if (!rows.length) return
      const timeout = testInfo?.timeout
      const at = performance.now()
      if (timeout) testInfo.setTimeout(0)
      inStop = true
      try {
        const choice = await send('checkpoint', {
          id: 'watchpoint.plan',
          title: scenario + ' · ' + variant + ' — Review the plan',
          checks: [
            initial.length
              ? 'Start to run. Add a note to request fixes and skip this test.'
              : 'Add notes beside any step. Choose Start when ready.',
          ],
          next: rows[0].title,
          outline: rows,
        })
        if (choice.type !== 'next') request = choice.type
        started = !request
        inStop = false
      } finally {
        if (timeout)
          testInfo.setTimeout(timeout + Math.ceil(performance.now() - at))
      }
    }
    if (live) {
      stop.browser = session.browser
      stop.nameContext = session.name
    }
    stop.trackSource = (file) => approval?.source(file)
    stop.expected = (text) => {
      expected = text
    }
    stop.progress = (role, text, { record = false, source } = {}) => {
      const title = describe(role, text)
      lastActivity = title
      const show = () => send('progress', { title, checks: [], next: '' })
      if (!record) return show()
      if (
        source !== undefined &&
        !/^[\w./-]+\.behavior\.md:[1-9]\d*$/.test(source)
      )
        throw Error('Invalid behavior reference')
      if (source) approval?.source(source)
      const ref = source ? ' · `' + source + '`' : ''
      return log.append('\n' + title + ref + '\n').then(show)
    }
    stop.skipped = (role, text) => pending.push('SKIP ' + describe(role, text))
    stop.expect = assertions(expect, describe, pending)
    stop.forRole = (role) => (actual, text) => stop.expect(role, actual, text)
    let returned = false
    try {
      if (initial.length) await stop.plan([])
      if (!request) {
        await run(pages, stop)
        returned = true
      }
    } catch (error) {
      if (!inStop && !terminating) {
        try {
          await stop(
            {
              id: 'watchpoint.final',
              title: 'FAIL — scenario stopped and cannot resume',
              checks: [
                lastActivity && 'During — ' + lastActivity,
                expected && 'Expected — ' + expected,
              ].filter(Boolean),
              next: 'Skip test or end run',
            },
            'failure',
          )
        } catch {
          console.warn('Failure review interrupted')
        }
      }
      throw error
    } finally {
      // A corrected run may have no pending checks at the prior failure point.
      if (returned && (pending.length || (live && prior.has('watchpoint.final'))))
        await stop(
          {
            id: 'watchpoint.final',
            title: pending.length ? 'Remaining checks' : 'Review previous failure',
            next: 'Teardown',
          },
          'final',
        )
      if (prior.size) {
        const reason =
          (returned ? 'Missing' : 'Unreachable') +
          ' findings ' +
          [...prior.keys()].join(', ')
        await log.append('\n' + reason + '\n')
        if (returned && !recovered) throw Error(reason)
      }
      if (seeking) {
        const reason =
          (returned ? 'Missing' : 'Unreachable') + ' target ' + destination
        await log.append('\n' + reason + '\n')
        if (returned) throw Error(reason)
      }
      if (!request && !seen.size)
        await log.append('\nNo inspection checkpoints reached.\n')
    }
    if (recovered) throw recovered.error
    if (started && [...planned.keys()].some((key) => !seen.has(key)))
      throw Error('Review outline contains unvisited checkpoints')
    if (approval && seen.size && !incomplete && approval.needsReview) {
      await stop(
        {
          id: 'watchpoint.approve',
          title: 'Review complete — ' + scenario + ' · ' + variant,
          checks: [
            seen.size +
              ' checkpoints reached. Does this test check the right behavior?',
          ],
          next: 'Approve for automatic runs, or choose Later to keep it in review.',
        },
        'approval',
      )
    }
    await session.check()
  } catch (error) {
    failed = true
    throw error
  } finally {
    await session.close(failed)
  }
  if (planned.size) {
    const notes = JSON.parse(
      await fs.readFile(planNotes, 'utf8').catch((error) => {
        if (error.code === 'ENOENT') return '{}'
        throw error
      }),
    )
    for (const [key, step] of planned) {
      const note = notes[key]?.trim()
      if (!note) continue
      await log.append(
        '\nPlan note — ' +
          key +
          '\n\n    ' +
          note.replace(/\n/g, '\n    ') +
          '\n',
      )
      await log.finding({ ...step, note, screenshots: [] })
    }
  }
  if (request) {
    if (!log.hasFindings)
      throw Error('A fix request requires a saved plan note')
    await log.append('\nFixes requested before Start. Test skipped.\n')
    approval.later(true, { mode: request, output: path.resolve(output) })
    return { requested: request }
  }
  await log.append('\nScenario complete.\n')
  const noted = log.hasFindings
  if (decision === 'approve') approval.approve(noted)
  if (decision === 'later') approval.later(noted)
}
module.exports = { review }
