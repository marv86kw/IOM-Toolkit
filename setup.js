import { ratingReasons } from './community-rules.js'
import { readPanel } from './scan.js'
import { available, infer, readings } from './infer.js'
import { names, upgrades } from './tables.js'
import { blank, validate, diggyKeys } from './profile.js'
import { diggyFields, bindDiggy } from './intake.js'
import { upCap } from './player.js'

const field = (name, label, v, max = 1e9, step = 1, min = 0) =>
  '<label><span>' +
  label +
  '</span><input type="number" name="' +
  name +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" inputmode="' +
  (step === 1 ? 'numeric' : 'decimal') +
  '" value="' +
  (Number.isFinite(v) ? v : '') +
  '"></label>'

const check = (name, title, value) =>
  '<label class="toggle"><input type="checkbox" name="' +
  name +
  '"' +
  (value ? ' checked' : '') +
  '>' +
  title +
  '</label>'

const accountKeys = ['founder', 'chests', 'geoduck', 'archBundle', 'dc14', ...diggyKeys]
function fragmentFields(x) {
  return `<details id="bonusFields"><summary>Fragment bonuses</summary>
    <div class="inputs">
      ${field('founder', 'Founder Lounge', x.founder, 13)}
      ${field('chests', 'Mythic chests', x.chests, 1e12)}
    </div>
    ${check('archBundle', 'Archaeology bundle', x.archBundle)}
    ${check('dc14', 'Divine Challenge 14', x.dc14)}
    ${check('geoduck', 'Geoduck tribute', x.geoduck)}
    ${diggyFields(x)}
  </details>`
}

// A mismatch is a property of the current inputs. The screenshot stays intact.
// Re-run from scratch after each user decision so discarded constraints never leak.
export function reviewLevels(
  profile,
  observed,
  { rage = false, keep = false, answers = {}, skipped = [] } = {},
) {
  const included = Object.fromEntries(Object.entries(observed).filter(([key]) => !skipped.includes(key)))
  const active = available(profile)
  const known = {}
  for (const id of active) {
    if (keep && profile.up[id]) known[id] = profile.up[id]
    if (answers[id] !== undefined) known[id] = answers[id]
  }
  const outcome = infer(profile, included, { rage, known })
  if (outcome.conflicts.length) return outcome
  if (Object.keys(profile.up).some((k) => profile.up[k] && !active.includes(+k)))
    throw Error('An existing upgrade is locked at this level or Ascension.')
  const inferred = active.filter((k) => k in outcome.fixed && !(k in known))
  const confirmed = active.filter((k) => k in known)
  const draft = { ...profile, up: { ...profile.up, ...outcome.fixed }, pending: outcome.pending }
  return { ...outcome, inferred, confirmed, draft }
}

// Keep gaps visible. For instance, 0, 2 and 4 must never look like 0–4.
function choices(values) {
  if (values.length < 5) return values.join(' / ')
  const runs = []
  for (const n of values) {
    const last = runs.at(-1)
    if (last && n === last[1] + 1) last[1] = n
    else runs.push([n, n])
  }
  return runs.map(([lo, hi]) => (lo === hi ? lo : lo + '–' + hi)).join(', ')
}

function question(id, domain, value) {
  const name = 'lock' + id
  const title = upgrades[id][0].replaceAll('/', ' / ').replaceAll('&', ' & ')
  const pick =
    domain.length <= 4
      ? `<select name="${name}"><option value="">—</option>` +
        domain.map((v) => `<option ${value === v ? 'selected' : ''}>${v}</option>`).join('') +
        '</select>'
      : `<input name="${name}" type="number" min="${domain[0]}" max="${domain.at(-1)}" inputmode="numeric" step="1" placeholder="—" value="${value ?? ''}">`
  return `<label class="upgrade-choice"><span>${title}<small>Levels · ${choices(domain)}</small></span>${pick}</label>`
}

function levels(title, ids, p) {
  if (!ids.length) return ''
  return (
    `<details><summary>${title} · ${ids.length}</summary><table>` +
    ids
      .map((id) => `<tr><td>${upgrades[id][0]}</td><td>${p.up[id] || 0} / ${upCap(p, id)}</td></tr>`)
      .join('') +
    '</table></details>'
  )
}

// Nothing is sent until a player taps a thumb. Back and retry reuse this ID.
function ratingPanel() {
  const panel = document.createElement('div')
  panel.className = 'rate-import'
  const thumb = `<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
    <path d="M3 10h4v11H3zM7 10l4-5 1-3c3 0 3 2 2 7h5a2 2 0 0 1 2 2.4l-1.6 7A3 3 0 0 1 16.5 21H7"/></svg>`
  panel.innerHTML = `<div class="rating-row"><b>Did the upgrades match?</b>
    <button type="button" aria-label="Thumbs up" title="Yes" aria-pressed="false">${thumb}</button>
    <button type="button" aria-label="Thumbs down" title="No" aria-pressed="false">${thumb}</button>
    </div>
    <div class="rating-options" hidden><span>What was off? Optional</span>
      ${Object.entries(ratingReasons)
        .map(
          ([key, title]) =>
            `<button type="button" data-reason="${key}" aria-pressed="false">${title}</button>`,
        )
        .join('')}
    </div>
    <small>Shares your vote, optional reason, input method and upgrade counts.</small>
    <small role="status"></small>`
  const [up, down] = panel.querySelectorAll('.rating-row button')
  const options = panel.querySelector('.rating-options')
  const status = panel.querySelector('[role=status]')
  let id,
    counts,
    sent,
    sending = false

  function paint() {
    up.setAttribute('aria-pressed', String(sent?.vote === 1))
    down.setAttribute('aria-pressed', String(sent?.vote === -1))
    options.hidden = sent?.vote !== -1
    for (const el of options.querySelectorAll('button'))
      el.setAttribute('aria-pressed', String(sent?.reason === el.dataset.reason))
  }

  async function send(vote, reason = null) {
    if (sending) return
    sending = true
    for (const el of panel.querySelectorAll('button')) el.disabled = true
    status.textContent = 'Sending…'
    try {
      id ??= crypto.randomUUID()
      const payload = { format: 'iom-rating/1', id, consent: true, vote, reason, ...counts }
      const response = await fetch('/api/import-rating', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify(payload),
        redirect: 'error',
        keepalive: true,
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok || !(await response.json()).received) throw Error()
      sent = payload
      paint()
      status.textContent = 'Thanks for rating this import.'
    } catch {
      status.textContent = 'Rating not sent. Tap again to retry.'
    } finally {
      sending = false
      for (const el of panel.querySelectorAll('button')) el.disabled = false
    }
  }
  up.onclick = () => send(1)
  down.onclick = () => send(-1)
  for (const el of options.querySelectorAll('button')) el.onclick = () => send(-1, el.dataset.reason)
  return (result, source) => {
    counts = {
      source,
      inferred: result.inferred.length,
      confirmed: result.confirmed.length,
      pending: result.pending.length,
    }
    return panel
  }
}

export function setup(initial, modal, apply, scan = null, save = null, fullImport = false) {
  const base = initial.source === 'Example' ? blank() : structuredClone(initial)
  modal(
    'Review stats',
    `<form id="setup">
    <ol class="wizard-steps" aria-label="Game import"><li>Stats</li><li>Upgrades</li><li>Review</li></ol>
    <section id="statStep">
      <label class="drop" ${scan ? 'hidden' : ''}>Read stats screenshot<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>
      <p id="scanStatus" class="sub" role="status"></p>
      <div class="inputs setup-main">
        ${field('level', 'Arch level', base.level, 999, 1, 1)}
        ${field('record', 'Highest stage', base.record, 999, 1, 1)}
        <label>Ascension<select name="asc"><option value="0">None</option><option value="1">I</option><option value="2">II</option></select></label>
        ${field('speed', 'Speed pool', base.speed, Number.MAX_SAFE_INTEGER)}
      </div>
      <div class="head"><h3>Stat points <small class="fill-label">Manual fill</small></h3><span class="sub" id="allocation"></span></div>
      <div class="inputs points">${names.map((name, i) => field('pt' + i, name, base.stats[i], 55)).join('')}</div>
      ${check('rage', 'Enrage active in screenshot')}
      ${Object.values(base.up).some(Boolean) ? check('keep', 'Keep existing nonzero upgrades') : ''}
      <details id="observed"><summary>Miner stats</summary><div class="inputs">
        ${Object.entries(readings)
          .map(([k, [title, unit]]) => field(k, title + ' ' + unit, undefined, 1e9, unit ? 'any' : 1))
          .join('')}
      </div></details>
      <div id="bonusHome">${fragmentFields(base.ext)}</div>
    </section>
    <section id="mismatch" hidden>
      <div id="difference"></div><div id="bonusCheck"></div>
      <button id="skipStats" class="quiet" type="button">Use other stats</button>
    </section>
    <section id="matches" hidden></section>
    <section id="finish" hidden></section>
    <p role="alert" id="wizardError" hidden></p>
    <div class="setup-actions">
      <button type="button" class="quiet" id="previous" hidden>Back</button>
      <button type="submit" class="primary" id="calculate">Calculate upgrades</button>
      <button type="submit" class="primary" id="applyLevels" hidden>Save game</button>
    </div>
  </form>`,
  )
  const form = document.getElementById('setup')
  bindDiggy(form)
  const dialog = form.closest('dialog')
  const $ = (id) => form.querySelector('#' + id)
  const el = (name) => form.elements.namedItem(name)
  const title = dialog.querySelector('h2')
  title.id = 'importTitle'
  title.tabIndex = -1
  const rating = ratingPanel()
  const skipped = new Set()
  const answers = {}
  let step, report, current, conflicts, retryFrom
  const observed = () =>
    Object.fromEntries(
      Object.keys(readings)
        .filter((k) => el(k).value !== '')
        .map((k) => [k, el(k).valueAsNumber]),
    )
  const statText = (k) => readings[k][0] + ' ' + el(k).value + readings[k][1]
  function page(id, heading, action, index) {
    step = id
    for (const name of ['statStep', 'mismatch', 'matches', 'finish']) $(name).hidden = name !== id
    title.textContent = heading
    form.querySelectorAll('.wizard-steps li').forEach((li, i) => {
      li.classList.toggle('done', i < index)
      if (i === index) li.setAttribute('aria-current', 'step')
      else li.removeAttribute('aria-current')
    })
    $('previous').hidden = id === 'statStep'
    $('previous').textContent = 'Back'
    $('calculate').hidden = id === 'finish'
    $('applyLevels').hidden = id !== 'finish'
    $('calculate').textContent = action
    $('wizardError').hidden = true
    dialog.scrollTop = 0
    title.focus({ preventScroll: true })
  }
  function error(message) {
    $('wizardError').textContent = message
    $('wizardError').hidden = false
    $('wizardError').scrollIntoView({ block: 'center' })
  }
  function statsPage() {
    $('bonusHome').append($('bonusFields'))
    $('matches').replaceChildren()
    skipped.clear()
    page('statStep', 'Review stats', 'Calculate upgrades', 0)
  }
  function countPoints() {
    let used = 0
    names.forEach((_, i) => {
      const input = el('pt' + i)
      input.disabled = i >= 5 + Number(el('asc').value)
      input.parentElement.hidden = input.disabled
      if (!input.disabled) used += Number(input.value)
    })
    $('allocation').textContent = used + ' assigned'
  }
  function markManual(k) {
    const badge = document.createElement('small')
    badge.className = 'fill-label'
    badge.textContent = 'Manual fill'
    el(k).closest('label').querySelector('span').append(' ', badge)
  }
  function showScan(data) {
    for (const k of Object.keys(readings)) el(k).value = data[k] ?? ''
    for (const k of ['level', 'record']) if (data[k]) el(k).value = data[k]
    $('scanStatus').textContent =
      Object.values(data).filter(Number.isFinite).length + ' of 27 values read'
    $('scanStatus').className = 'sub good'
    const missing = Object.keys(readings).filter(
      (k) => data[k] == null && (el('asc').value === '2' || !k.startsWith('gleam')),
    )
    for (const badge of form.querySelectorAll('.inputs .fill-label')) badge.remove()
    for (const k of [...missing, 'level', 'record']) if (data[k] == null) markManual(k)
    if (missing.length || !data.level || !data.record) $('scanStatus').className = 'sub'
    $('observed').open = missing.length > 0
    $('observed').querySelector('summary').textContent =
      'Miner stats' + (missing.length ? ' · ' + missing.length + ' unread' : '')
  }
  el('asc').value = base.asc
  let scanned = !!scan
  for (const name of ['record', 'level', 'speed', 'founder', 'chests', ...names.map((_, i) => 'pt' + i)])
    el(name).required = true
  if (scan) showScan(scan)
  else {
    $('scanStatus').textContent = 'Manual entry or screenshot'
    $('observed').open = true
  }
  countPoints()
  statsPage()
  el('photo').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    $('calculate').disabled = e.target.disabled = true
    try {
      showScan(await readPanel(file))
      scanned = true
      for (const id of Object.keys(answers)) delete answers[id]
    } catch (err) {
      error(err.message)
    } finally {
      $('calculate').disabled = e.target.disabled = false
      e.target.value = ''
    }
  }
  function profile() {
    const p = structuredClone(base)
    p.speed = el('speed').valueAsNumber
    p.level = el('level').valueAsNumber
    p.record = el('record').valueAsNumber
    p.asc = Number(el('asc').value)
    p.stats = names.map((_, i) => (el('pt' + i).disabled ? 0 : el('pt' + i).valueAsNumber))
    for (const k of accountKeys) {
      const input = el(k)
      const v = input.type === 'checkbox' ? Number(input.checked) : input.valueAsNumber
      if (p.ext[k] !== v) p.from = p.from.filter((key) => key !== k)
      p.ext[k] = v
    }
    return p
  }
  function note() {
    if (!skipped.size) return ''
    return `<div class="held-stat">Excluded from calculation · ${[...skipped].map(statText).join(', ')}</div>`
  }
  function showMismatch(keys, from) {
    conflicts = keys
    retryFrom = from
    const frag = keys.includes('frag')
    $('difference').innerHTML = `<div class="held-stat"><b>${keys.map(statText).join(' · ')}</b>
      <div>${frag ? 'No match with these bonuses and points.' : 'No match with the current build.'}</div></div>`
    if (frag) {
      $('bonusCheck').append($('bonusFields'))
      $('bonusFields').open = true
    } else $('bonusHome').append($('bonusFields'))
    $('skipStats').hidden = !Object.keys(observed()).some(
      (k) => !skipped.has(k) && !keys.includes(k) && (el('asc').value === '2' || !k.startsWith('gleam')),
    )
    $('skipStats').textContent =
      keys.length === 1
        ? 'Continue without ' + readings[keys[0]][0].toLowerCase()
        : 'Continue without these ' + keys.length + ' readings'
    page(
      'mismatch',
      'Check ' + (keys.length === 1 ? readings[keys[0]][0].toLowerCase() : 'stats'),
      frag ? 'Recalculate' : from === 'matches' ? 'Review levels' : 'Review stats',
      1,
    )
    if (!frag) $('previous').hidden = true
  }
  function counts(found, entered, pending) {
    return `<div class="wizard-counts" aria-live="polite">
      <span><strong>${found}</strong>Inferred</span><span><strong data-confirmed>${entered}</strong>Confirmed</span>
      <span><strong data-left>${pending}</strong>To check</span></div>`
  }
  function showQuestions() {
    const { inferred, confirmed, pending, domains, draft } = report
    $('matches').innerHTML =
      counts(inferred.length, confirmed.length, pending.length) +
      note() +
      '<h3>Confirm upgrade levels</h3>' +
      pending.map((k) => question(k, domains[k], answers[k])).join('') +
      levels('Inferred upgrades', inferred, draft) +
      levels('Saved upgrades', confirmed, draft)
    page('matches', 'Your upgrades', 'Review build', 1)
    countAnswers()
  }
  function countAnswers() {
    const n = report.pending.filter((id) => answers[id] !== undefined).length
    $('matches').querySelector('[data-left]').textContent = report.pending.length - n
    $('matches').querySelector('[data-confirmed]').textContent = report.confirmed.length + n
  }
  function finish(result) {
    current = validate(result.draft)
    const { pending, confirmed, inferred } = result
    $('finish').innerHTML =
      counts(inferred.length, confirmed.length, pending.length) +
      note() +
      `<div class="build-line">Level ${current.level} · Stage ${current.record} · Ascension ${['0', 'I', 'II'][current.asc]}</div>` +
      (pending.length
        ? '<p class="sub">Pending upgrades keep the previous level or default to 0.</p>' +
          levels('Still to check', pending, current)
        : '') +
      levels('Confirmed upgrades', confirmed, current) +
      levels('Inferred upgrades', inferred, current) +
      '<button type="button" class="quiet" id="editDraft">Edit in My Game</button>'
    $('editDraft').before(rating(result, scanned ? (fullImport ? 'full' : 'partial') : 'manual'))
    $('editDraft').onclick = () => accept(false)
    $('applyLevels').textContent = save
      ? pending.length
        ? 'Save with ' + pending.length + ' pending'
        : 'Save game'
      : 'Apply to My Game'
    page('finish', pending.length ? 'Review build' : 'Ready to save', '', 2)
  }
  function accept(direct) {
    dialog.close()
    if (direct && save) save(current)
    else apply(current)
  }
  function calculate(from) {
    try {
      const res = reviewLevels(profile(), observed(), {
        skipped: [...skipped],
        rage: el('rage').checked,
        keep: el('keep')?.checked,
        answers: from === 'matches' ? answers : {},
      })
      if (res.conflicts.length) return showMismatch(res.conflicts, from)
      if (from === 'statStep') {
        report = res
        // Keep earlier answers only where they still fit the edited inputs.
        for (const k of Object.keys(answers)) {
          if (!report.pending.includes(+k) || !report.domains[k].includes(answers[k])) delete answers[k]
        }
        if (report.pending.length) return showQuestions()
      }
      finish(res)
    } catch (err) {
      error(err.message)
    }
  }
  function goBack() {
    if ((step === 'mismatch' && retryFrom === 'matches') || (step === 'finish' && report.pending.length))
      return showQuestions()
    const flagged = step === 'mismatch' ? conflicts[0] : null
    statsPage()
    if (flagged) {
      $('observed').open = true
      el(flagged).focus()
      el(flagged).scrollIntoView({ block: 'center' })
    }
  }
  $('previous').onclick = goBack
  $('skipStats').onclick = () => {
    if (!form.reportValidity()) return
    for (const k of conflicts) skipped.add(k)
    calculate(retryFrom)
  }
  form.oninput = (e) => {
    $('wizardError').hidden = true
    const input = e.target
    const name = input.name
    if (name.startsWith('lock')) {
      const id = name.slice(4)
      const v = Number(input.value)
      const valid = input.value === '' || report.domains[id].includes(v)
      input.setCustomValidity(valid ? '' : 'Choose one of the listed levels.')
      if (!valid || input.value === '') delete answers[id]
      else answers[id] = v
      countAnswers()
    } else if (step === 'statStep') {
      if (name === 'asc' || name.startsWith('pt')) countPoints()
    }
  }
  form.addEventListener(
    'invalid',
    (e) => {
      const panel = e.target.closest('details')
      if (panel) panel.open = true
    },
    true,
  )
  form.onsubmit = (e) => {
    e.preventDefault()
    if ($('calculate').disabled) return
    if (step === 'finish') accept(true)
    else if (step === 'mismatch' && !conflicts.includes('frag')) goBack()
    else calculate(step === 'mismatch' ? retryFrom : step)
  }
}
