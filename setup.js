import { hiddenMaxProposal } from './upgrade-reader.js'
import { imageTarget } from './paste.js'
import {
  bonusKeys,
  displayAnswer,
  savedAnswers,
  solveImport,
  titleOf,
  minimumAscension,
} from './joint.js'
import { correctionItems, correctionPanel } from './review-ui.js'
import { ratingReasons } from './community-rules.js'
import { readPanel } from './scan.js'
import { available, infer, readings } from './infer.js'
import { names, upgrades, requiredStage } from './tables.js'
import { blank, validate, diggyKeys } from './profile.js'
import {
  speedField,
  diggyFields,
  bindDiggy,
  founderField,
  bindFounder,
  guidedField,
  helpButton,
} from './intake.js'
import { caps, upCap } from './player.js'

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

const accountKeys = ['founder', 'chests', 'hestia', 'geoduck', 'archBundle', 'dc14', ...diggyKeys]
function fragmentFields(x) {
  return `<details id="bonusFields"><summary>Fragment bonuses</summary>
    <div class="inputs">
      ${founderField(x.founder)}
      ${guidedField('chests', field('chests', titleOf('chests'), x.chests, 1e12))}
      ${field('hestia', 'Hestia idol', x.hestia, 3000)}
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
  const included = Object.fromEntries(
    Object.entries(observed).filter(([key]) => !skipped.includes(key)),
  )
  const active = available(profile)
  const known = {}
  for (const id of active) {
    if (keep && profile.up[id]) known[id] = profile.up[id]
    if (answers[id] !== undefined) known[id] = answers[id]
  }
  const outcome = infer(profile, included, { rage, known })
  if (outcome.conflicts.length) return outcome
  if (Object.keys(profile.up).some((k) => profile.up[k] && !active.includes(+k)))
    throw Error('An existing upgrade is locked at this stage or Ascension.')
  const inferred = active.filter((k) => k in outcome.fixed && !(k in known))
  const confirmed = active.filter((k) => k in known)
  const draft = { ...profile, up: { ...profile.up, ...outcome.fixed }, pending: outcome.pending }
  return { ...outcome, inferred, confirmed, draft }
}

// Keep gaps visible. For instance, 0, 2 and 4 must never look like 0–4.
function choicesText(values) {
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
  return `<label class="upgrade-choice"><span>${title}<small>Levels · ${choicesText(domain)}</small></span>${pick}</label>`
}

function levels(title, ids, p) {
  if (!ids.length) return ''
  return (
    `<details><summary>${title} · ${ids.length}</summary><table>` +
    ids
      .map(
        (id) => `<tr><td>${upgrades[id][0]}</td><td>${p.up[id] || 0} / ${upCap(p, id)}</td></tr>`,
      )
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
  for (const el of options.querySelectorAll('button'))
    el.onclick = () => send(-1, el.dataset.reason)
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

export function setup(
  initial,
  modal,
  apply,
  scan = null,
  save = null,
  fullImport = false,
  context = {},
) {
  const info = { manual: new Set(), rows: {}, ...context }
  const manual = new Set(info.manual)
  // The checkbox is authoritative even when the player leaves it unchecked.
  manual.add('founder')
  if (!info.defer && (initial.totalInfChecked || initial.ext.totalInf > 0)) manual.add('totalInf')
  const prior = info.prior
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
        ${speedField('setupSpeed', base.speed)}
      </div>
      <div class="head"><h3>Stat points <small class="fill-label">Manual fill</small></h3><span class="sub" id="allocation"></span></div>
      <div class="inputs points">${names.map((name, i) => field('pt' + i, name, base.stats[i])).join('')}</div>
      <div id="pointUpgrade" class="sub" role="status"></div>
      <div id="jointNote" class="sub"></div>
      ${check('autoSolve', 'Find missing bonuses & Enrage', !!scan)}
      ${check('rage', 'Enrage active in screenshot')}
      ${!prior && Object.values(base.up).some(Boolean) ? check('keep', 'Keep existing nonzero upgrades') : ''}
      <details id="observed"><summary>Miner stats</summary><div class="inputs">
        ${Object.entries(readings)
          .map(([k, [title, unit]]) =>
            field(k, title + ' ' + unit, undefined, 1e9, unit ? 'any' : 1),
          )
          .join('')}
      </div></details>
      <div id="bonusHome">${fragmentFields(base.ext)}</div>
    </section>
    <section id="bonusStep" hidden></section>
    <section id="mismatch" hidden>
      <div id="difference"></div><div id="bonusCheck"></div>
      <button id="skipStats" class="quiet" type="button">Use other stats</button>
    </section>
    <section id="matches" hidden></section>
    <section id="finish" hidden></section>
    <p role="alert" id="wizardError" hidden></p>
    <p class="sub" role="status" id="solving" hidden>Checking combinations…</p>
    <div class="setup-actions">
      <button type="button" class="quiet" id="previous" hidden>Back</button>
      <button type="submit" class="primary" id="calculate">Calculate upgrades</button>
      <button type="submit" class="primary" id="applyLevels" hidden>Save game</button>
    </div>
  </form>`,
  )
  const form = document.getElementById('setup')
  bindFounder(form)
  bindDiggy(form)
  const dialog = form.closest('dialog')
  const $ = (id) => form.querySelector('#' + id)
  const el = (name) => form.elements.namedItem(name)
  const title = dialog.querySelector('h2')
  title.id = 'importTitle'
  title.tabIndex = -1
  const rating = ratingPanel()
  const skipped = new Set()
  const share = correctionPanel()
  let answers = {},
    bonusAnswers = {},
    choices = {},
    originalScan = info.statScan ?? scan,
    worker,
    busy = false
  const history = []
  const remember = () => history.push(structuredClone({ answers, bonusAnswers, choices }))
  dialog.addEventListener('close', () => worker?.terminate(), { once: true })
  function solve(args) {
    if (typeof Worker === 'undefined') return Promise.resolve(solveImport(...args))
    return new Promise((resolve, reject) => {
      worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data))
      worker.onerror = () => {
        worker.terminate()
        worker = null
        try {
          resolve(solveImport(...args))
        } catch (err) {
          reject(err)
        }
      }
      worker.postMessage(args)
    })
  }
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
    for (const name of ['statStep', 'bonusStep', 'mismatch', 'matches', 'finish'])
      $(name).hidden = name !== id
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
    $('calculate').dataset.action = action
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
    $('bonusStep').replaceChildren()
    answers = {}
    choices = {}
    bonusAnswers = {}
    history.length = 0
    report = null
    skipped.clear()
    page('statStep', 'Review stats', 'Calculate upgrades', 0)
  }
  function countPoints() {
    el('hestia').closest('label').hidden = el('asc').value === '0'
    // The wizard can infer ownership from the entered points, even when maxed rows are hidden.
    const asc = Number(el('asc').value)
    const unlocked = el('record').valueAsNumber >= requiredStage[45]
    const baseCaps = caps({ asc, up: {} })
    const limits = unlocked ? caps({ asc, up: { 45: 1 } }) : baseCaps
    let used = 0
    let aboveBase = false
    names.forEach((_, i) => {
      const input = el('pt' + i)
      input.max = limits[i]
      input.disabled = !limits[i]
      input.parentElement.hidden = input.disabled
      if (!input.disabled) {
        used += Number(input.value)
        if (input.valueAsNumber > baseCaps[i]) aboveBase = true
      }
    })
    $('allocation').textContent = used + ' assigned'
    $('pointUpgrade').textContent = !aboveBase
      ? ''
      : unlocked
        ? 'These points require the 2× XP and +5 stat caps upgrade.'
        : 'The +5 stat caps upgrade unlocks at stage ' +
          requiredStage[45] +
          '. Check Highest stage.'
  }
  function markManual(k) {
    const badge = document.createElement('small')
    badge.className = 'fill-label'
    badge.textContent = 'Manual fill'
    el(k).closest('label').querySelector('span').append(' ', badge)
  }
  function showScan(data) {
    for (const k of Object.keys(readings)) el(k).value = data[k] ?? ''
    for (const k of ['level', 'record'])
      if (data[k]) el(k).value = data[k]
      else if (!prior && base[k] === 1) el(k).value = ''
    $('scanStatus').textContent =
      Object.values(data).filter(Number.isFinite).length + ' of 27 values read'
    $('scanStatus').className = 'sub good'
    const missing = Object.keys(readings).filter(
      (k) => data[k] == null && (el('asc').value === '2' || !k.startsWith('gleam')),
    )
    for (const badge of form.querySelectorAll('.inputs .fill-label')) badge.remove()
    for (const k of missing) markManual(k)
    const absent = ['level', 'record'].filter((k) => data[k] == null)
    if (absent.length)
      $('scanStatus').textContent +=
        ' · Check ' +
        absent.map((k) => (k === 'level' ? 'Arch level' : 'Highest stage')).join(' and ')
    if (missing.length || !data.level || !data.record) $('scanStatus').className = 'sub'
    $('observed').open = missing.length > 0
    $('observed').querySelector('summary').textContent =
      'Miner stats' + (missing.length ? ' · ' + missing.length + ' unread' : '')
  }
  function jointNote() {
    const smart = el('autoSolve').checked
    el('rage').closest('label').hidden = smart
    $('jointNote').textContent = smart
      ? 'Check Founder and Diggy under Fragment bonuses. Manual entries take priority.'
      : ''
  }
  jointNote()
  el('asc').value = base.asc
  let scanned = !!scan
  for (const name of [
    'record',
    'level',
    'speed',
    'founder',
    'chests',
    'hestia',
    ...names.map((_, i) => 'pt' + i),
  ])
    el(name).required = true
  if (scan) showScan(scan)
  else {
    $('scanStatus').textContent = 'Manual entry or screenshot'
    $('observed').open = true
  }
  countPoints()
  statsPage()
  el('photo').onchange = (e) => readPhoto(e.target.files[0])
  imageTarget(el('photo').closest('label'), 'Miner stats', (files) => {
    if (!el('photo').disabled) readPhoto(files[0])
  })
  async function readPhoto(file) {
    if (!file) return
    $('calculate').disabled = el('photo').disabled = true
    try {
      originalScan = await readPanel(file)
      showScan(originalScan)
      countPoints()
      el('autoSolve').checked = true
      jointNote()
      scanned = true
      for (const id of Object.keys(answers)) delete answers[id]
    } catch (err) {
      error(err.message)
    } finally {
      $('calculate').disabled = el('photo').disabled = false
      el('photo').value = ''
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
    if (p.asc !== base.asc || (prior && p.level < prior.level)) {
      p.up = {}
      p.pending = []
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
      (k) =>
        !skipped.has(k) && !keys.includes(k) && (el('asc').value === '2' || !k.startsWith('gleam')),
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
  function bonusSummary(r) {
    const combined = { ...r.inferredBonuses, ...bonusAnswers }
    const fields = Object.keys(combined)
    if (!fields.length) return ''
    return (
      '<details class="inferred-extras"><summary>Account checks · ' +
      fields.length +
      '</summary><table>' +
      fields
        .map(
          (k) =>
            '<tr><td>' +
            titleOf(k) +
            (k in bonusAnswers ? ' · confirmed' : '') +
            '</td><td>' +
            displayAnswer(k, combined[k]) +
            '</td></tr>',
        )
        .join('') +
      '</table></details>'
    )
  }
  function changes(r) {
    if (!prior || prior.asc !== r.draft.asc || prior.level > r.draft.level) return ''
    const p = r.draft,
      rows = []
    const add = (name, a, b) => {
      if (a !== b) rows.push('<tr><td>' + name + '</td><td>' + a + ' → ' + b + '</td></tr>')
    }
    add('Arch level', prior.level, p.level)
    add('Highest stage', prior.record, p.record)
    add('Speed Mod Pool', prior.speed, p.speed)
    names.forEach((k, i) => add(k, prior.stats[i], p.stats[i]))
    for (const k of Object.keys(p.ext)) add(titleOf(k), prior.ext[k], p.ext[k])
    for (const [k, v] of Object.entries(p.cards)) add(k + ' grade', prior.cards[k] || 0, v)
    for (const [k, v] of Object.entries(r.fixed)) add(upgrades[k][0], prior.up[k] || 0, v)
    return rows.length
      ? '<details><summary>Changes since last save · ' +
          rows.length +
          '</summary><table>' +
          rows.join('') +
          '</table></details>'
      : '<p class="sub">No changes detected in checked values.</p>'
  }
  function showBonus(q) {
    const { field: k, values, cap, min } = q
    const previous = prior?.ext[k]
    const start = previous != null && (!values || values.includes(previous)) ? previous : ''
    const small = !cap && values && values.length <= 6
    const buttons = values && values.length <= 36 && !cap ? values : []
    const desc = cap
      ? 'Enter your actual count. The bonus caps at ' + cap + '.'
      : values
        ? values.length + ' possible values'
        : 'Enter the total across all sets.'
    $('bonusStep').innerHTML =
      '<h3>' +
      titleOf(k) +
      (k === 'totalInf' || k === 'chests'
        ? ' ' + helpButton(k === 'chests' ? k : 'infernal')
        : '') +
      '</h3><p class="sub">' +
      desc +
      '</p>' +
      (small
        ? '<div class="answer-pills">' +
          values
            .map(
              (v) =>
                '<button class="outlined" type="button" data-answer="' +
                v +
                '">' +
                displayAnswer(k, v) +
                '</button>',
            )
            .join('') +
          '</div>'
        : '<div class="inputs">' +
          field('bonusAnswer', titleOf(k), start, k === 'chests' ? 1e12 : 100000, 1, min ?? 0) +
          '</div>' +
          (values
            ? '<details><summary>Possible values</summary>' +
              choicesText(values) +
              (cap ? '+' : '') +
              '</details>'
            : '')) +
      (previous !== undefined
        ? '<p class="sub">Saved · ' + displayAnswer(k, previous) + '</p>'
        : '')
    page('bonusStep', 'Account bonus', 'Input value', 1)
    if (small) $('calculate').hidden = true
    else {
      const field = el('bonusAnswer')
      field.required = true
      field.enterKeyHint = 'next'
      if (buttons.length) {
        $('bonusStep').querySelector('details')?.remove()
        field
          .closest('.inputs')
          .insertAdjacentHTML(
            'afterend',
            '<div class="value-grid bonus-grid">' +
              buttons
                .map(
                  (v) =>
                    '<button type="button" class="outlined" data-answer="' +
                    v +
                    '">' +
                    v +
                    '</button>',
                )
                .join('') +
              '</div>',
          )
      } else if (!field.value) field.focus({ preventScroll: true })
    }
    for (const pill of $('bonusStep').querySelectorAll('[data-answer]'))
      pill.onclick = () => answerBonus(+pill.dataset.answer)
  }
  function answerBonus(v) {
    if (busy) return
    const { values, field, cap } = report.question
    if (values && !values.includes(v) && !(cap && v >= cap))
      return error('That value does not match. Check your points and bonuses.')
    remember()
    bonusAnswers[field] = v
    $('bonusStep').replaceChildren()
    calculate('bonusStep')
  }
  function useAnswers(values, individual = false) {
    if (busy) return
    remember()
    if (individual) for (const k in values) choices[k] = report.domains[k]
    Object.assign(answers, values)
    calculate('matches')
  }
  function showQuestions() {
    const { inferred, confirmed, pending, domains, draft, order } = report
    const first = order[0]
    const reuse = savedAnswers(draft, prior, domains, answers)
    const n = Object.keys(reuse).length
    const maxable = order.filter((k) => domains[k].includes(upCap(draft, k)))
    const canMax = !info.coverage && maxable.length === pending.length
    const hidden = skipped.size ? null : hiddenMaxProposal(report, info, observed())
    const detected = confirmed.filter((k) => k in info.rows)
    const left = order.slice(1)
    $('matches').innerHTML =
      counts(inferred.length, confirmed.length, pending.length) +
      note() +
      (hidden
        ? '<div class="suggest-max">' +
          levels('Possible hidden upgrades', Object.keys(hidden), { ...draft, up: hidden }) +
          '<button type="button" id="hiddenConfirm" class="outlined full">Confirm ' +
          Object.keys(hidden).length +
          ' hidden at max</button></div>'
        : '') +
      (n
        ? '<button id="reuse" type="button" class="outlined full">Keep ' +
          n +
          ' matching saved levels</button>'
        : '') +
      '<h3>Next upgrade</h3>' +
      question(first, domains[first], undefined) +
      (domains[first].length <= 4
        ? '<div class="answer-pills">' +
          domains[first]
            .map(
              (v) =>
                '<button type="button" class="outlined" data-level="' +
                v +
                '">' +
                v +
                ' / ' +
                upCap(draft, first) +
                '</button>',
            )
            .join('') +
          '</div>'
        : '<div class="value-grid">' +
          domains[first]
            .map(
              (v) =>
                '<button type="button" class="outlined" data-level="' + v + '">' + v + '</button>',
            )
            .join('') +
          '</div>') +
      (canMax
        ? '<button type="button" id="allMax" class="quiet full">Confirm remaining ' +
          pending.length +
          ' at max</button>'
        : '') +
      (left.length
        ? '<details><summary>Other checks · ' +
          left.length +
          '</summary>' +
          left.map((k) => question(k, domains[k], undefined)).join('') +
          '</details>'
        : '') +
      bonusSummary(report) +
      changes(report) +
      levels('Inferred upgrades', inferred, draft) +
      levels('Screenshot levels', detected, draft) +
      levels(
        'Confirmed upgrades',
        confirmed.filter((k) => !detected.includes(k)),
        draft,
      )
    page('matches', 'Your upgrades', 'Review build', 1)
    if (n) $('reuse').onclick = () => useAnswers(reuse)
    if (hidden) $('hiddenConfirm').onclick = () => useAnswers(hidden)
    if (canMax)
      $('allMax').onclick = () =>
        useAnswers(Object.fromEntries(order.map((k) => [k, upCap(draft, k)])))
    for (const pill of $('matches').querySelectorAll('[data-level]'))
      pill.onclick = () => useAnswers({ [first]: +pill.dataset.level }, true)
    for (const k of order) {
      const input = el('lock' + k)
      input.oninput = () => {
        const v = input.value
        input.setCustomValidity(
          !v || domains[k].includes(+v) ? '' : 'Choose one of the listed levels.',
        )
        $('calculate').textContent = v ? 'Input value' : 'Review build'
      }
      if (input.tagName === 'SELECT') {
        input.onchange = () => {
          if (input.value !== '' && input.validity.valid) useAnswers({ [k]: +input.value }, true)
        }
      } else {
        input.enterKeyHint = 'next'
        input.onkeydown = (e) => {
          if (e.key === 'Enter' && input.value !== '') {
            e.preventDefault()
            if (input.reportValidity()) useAnswers({ [k]: +input.value }, true)
          }
        }
      }
    }
  }
  function finish(result, edits = {}) {
    const corrected = Object.keys(edits).map(Number)
    const inferred = result.inferred.filter((k) => !(k in edits))
    const confirmed = [...result.confirmed, ...corrected]
    const { pending } = result
    current = validate({ ...result.draft, up: { ...result.draft.up, ...edits } })
    const revised = {
      ...result,
      confirmed,
      inferred,
      draft: current,
      fixed: { ...result.fixed, ...edits },
    }
    $('finish').innerHTML =
      counts(inferred.length, confirmed.length, pending.length) +
      note() +
      `<div class="build-line">Level ${current.level} · Stage ${current.record} · Ascension ${['0', 'I', 'II'][current.asc]}</div>` +
      (pending.length
        ? '<p class="sub">Pending upgrades keep the previous level or default to 0.</p>' +
          levels('Still to check', pending, current)
        : '') +
      bonusSummary(result) +
      changes(revised) +
      levels(
        'Screenshot levels',
        confirmed.filter((k) => k in info.rows),
        current,
      ) +
      levels(
        'Confirmed upgrades',
        confirmed.filter((k) => !(k in info.rows)),
        current,
      ) +
      levels('Inferred upgrades', inferred, current) +
      '<button type="button" class="quiet" id="editDraft">Edit in My Game</button>'
    const items = correctionItems(current, originalScan, observed(), info, choices, skipped)
    if (result.inferred.length) {
      const editor = document.createElement('details')
      editor.className = 'correct-level'
      editor.innerHTML =
        '<summary>Correct an inferred level</summary>' +
        '<select id="correctionId" aria-label="Inferred upgrade">' +
        result.inferred
          .map(
            (k) =>
              '<option value="' +
              k +
              '">' +
              upgrades[k][0] +
              ' · ' +
              current.up[k] +
              ' / ' +
              upCap(current, k) +
              '</option>',
          )
          .join('') +
        '</select><div class="answer-pills"><input type="number" id="correctedLevel" inputmode="numeric" aria-label="Corrected level" min="0" step="1">' +
        '<button type="button" class="outlined" id="correctUpgrade">Use this level</button></div>'
      $('editDraft').before(editor)
      const choose = $('correctionId'),
        input = $('correctedLevel')
      choose.onchange = () => {
        input.max = upCap(current, choose.value)
        input.value = current.up[choose.value]
      }
      choose.onchange()
      const correct = () => {
        if (!input.reportValidity() || input.value === '') return
        const key = choose.value,
          next = { ...edits, [key]: input.valueAsNumber }
        if (next[key] === result.draft.up[key]) delete next[key]
        try {
          finish(result, next)
        } catch (e) {
          error(e.message)
        }
      }
      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          correct()
        }
      }
      $('correctUpgrade').onclick = correct
      if (corrected.length) {
        const warning = document.createElement('div')
        warning.className = 'held-stat'
        warning.textContent = 'Manual changes may differ from the scanned stats.'
        for (const k of corrected) {
          const key = String(k),
            before = result.draft.up[k],
            after = edits[k]
          const row = document.createElement('div')
          row.textContent = upgrades[k][0] + ' · ' + before + ' → ' + after
          warning.append(row)
          items.push({ kind: 'inference', key, before, after })
        }
        const reset = document.createElement('button')
        reset.type = 'button'
        reset.className = 'quiet'
        reset.textContent = 'Restore inferred levels'
        reset.onclick = () => finish(result)
        warning.append(reset)
        editor.before(warning)
      }
    }
    // Only include displayed measurements that constrain a checked answer.
    for (const item of items)
      if (['choice', 'inference'].includes(item.kind)) {
        const evidence = Object.fromEntries(
          Object.entries(observed()).filter(
            ([key]) => !skipped.has(key) && readings[key][2].includes(+item.key),
          ),
        )
        if (Object.keys(evidence).length) item.evidence = evidence
      }
    $('editDraft').before(rating(revised, scanned ? (fullImport ? 'full' : 'partial') : 'manual'))
    if (items.length) $('editDraft').before(share(current, items))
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
  function back() {
    if (busy) return
    $('finish').replaceChildren()
    if (step === 'finish' && report?.pending?.length) return showQuestions()
    if (history.length) {
      const last = history.pop()
      answers = last.answers
      bonusAnswers = last.bonusAnswers
      choices = last.choices
      $('bonusStep').replaceChildren()
      return calculate('back')
    }
    const flag = step === 'mismatch' ? conflicts[0] : null
    statsPage()
    if (flag) {
      $('observed').open = true
      el(flag).focus()
    }
  }
  async function calculate(from) {
    if (busy) return
    if (from === 'matches' && !report) return
    busy = true
    const controls = Array.from(
      form.querySelectorAll('button:enabled, input:enabled, select:enabled'),
    )
    try {
      const p = profile()
      const obs = observed()
      for (const k of skipped) delete obs[k]
      if (p.asc < minimumAscension(p.cards, obs))
        throw Error('Check Ascension against the card tiers and gleaming stats.')
      const smart = el('autoSolve').checked
      let rage = el('rage').checked
      const unknown = smart
        ? bonusKeys.filter((k) => !manual.has(k) && (k === 'rage' || !p.from.includes(k)))
        : []
      if (!smart && info.defer) unknown.push('totalInf')
      const known = { ...answers }
      if (p.asc === base.asc && (!prior || p.level >= prior.level)) {
        if (el('keep')?.checked)
          for (const k of available(p)) if (p.up[k] && !p.pending?.includes(k)) known[k] = p.up[k]
        for (const k of available(p)) if (manual.has('up.' + k) && k in p.up) known[k] = p.up[k]
        Object.assign(known, info.rows)
      }
      for (const k of Object.keys(known))
        if (!available(p).includes(+k))
          throw Error('Check your highest stage, Arch level and Ascension.')
      for (const [key, v] of Object.entries(bonusAnswers)) {
        if (key === 'rage') rage = !!v
        else p.ext[key] = v
      }
      $('solving').hidden = false
      $('calculate').textContent = 'Checking…'
      controls.forEach((el) => (el.disabled = true))
      const opts = { known, rage, unknown: unknown.filter((k) => !(k in bonusAnswers)) }
      // Adding an upgrade constraint cannot reintroduce any excluded bonuses.
      // Back and changed inputs always restart from all possibilities.
      const restrict = from === 'matches' && report?.draft
      if (restrict) {
        p.ext = structuredClone(report.draft.ext)
        opts.unknown = []
        opts.rage = report.rage
      }
      const res = await solve([p, obs, opts])
      if (restrict) res.inferredBonuses = report.inferredBonuses
      if (res.conflicts?.length) {
        if (Object.keys(answers).length && from === 'matches') {
          const last = history.pop()
          answers = last.answers
          choices = last.choices
          showQuestions()
          return error(
            'Those levels conflict with ' +
              res.conflicts.map((k) => readings[k][0]).join(', ') +
              '. Check them individually.',
          )
        }
        showMismatch(res.conflicts, from)
        $('previous').hidden = false
        return
      }
      report = res
      if (res.question) return showBonus(res.question)
      $('bonusStep').replaceChildren()
      if (res.pending.length) return showQuestions()
      finish(res)
    } catch (err) {
      if (history.length && from !== 'back') {
        const last = history.pop()
        answers = last.answers
        choices = last.choices
        bonusAnswers = last.bonusAnswers
        if (report?.question) showBonus(report.question)
        else if (report?.pending?.length) showQuestions()
      }
      error(err.message)
    } finally {
      busy = false
      controls.forEach((el) => (el.disabled = false))
      $('solving').hidden = true
      if ($('calculate').textContent === 'Checking…')
        $('calculate').textContent = $('calculate').dataset.action
    }
  }
  $('previous').onclick = back
  $('skipStats').onclick = () => {
    if (!form.reportValidity()) return
    for (const k of conflicts) skipped.add(k)
    calculate('skip')
  }
  form.oninput = (e) => {
    $('wizardError').hidden = true
    const name = e.target.name || ''
    if (name === 'asc' || name === 'record' || name.startsWith('pt')) countPoints()
    if (name === 'autoSolve') jointNote()
    if (accountKeys.includes(name)) {
      manual.add(name)
      // Direct edits on the mismatch screen supersede earlier answers.
      delete bonusAnswers[name]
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
    if (busy || $('calculate').disabled) return
    if (step === 'finish') accept(true)
    else if (step === 'bonusStep') {
      if (el('bonusAnswer')) answerBonus(el('bonusAnswer').valueAsNumber)
    } else if (step === 'matches') {
      const entered = report.order.find((k) => el('lock' + k).value !== '')
      if (entered) useAnswers({ [entered]: Number(el('lock' + entered).value) }, true)
      else finish(report)
    } else if (step === 'mismatch' && !conflicts.includes('frag')) back()
    else calculate(step)
  }
}
