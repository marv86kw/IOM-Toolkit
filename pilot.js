import { imageTarget } from './paste.js'
import { captureFrom, pixels, slots } from './pilot-read.js'
import {
  backupCheck,
  compare,
  contextLabels,
  coveredWindows,
  sameLevel,
  isLevelUp,
  duplicate,
  imported,
  labels,
  measures,
  packet,
  sample,
  stages,
  version,
} from './pilot-data.js'
import {
  limitCards,
  inputTiles,
  helpButton,
  cardReview,
  setupPrompt,
  diggyFields,
  bindDiggy,
} from './intake.js'
import { readings as statLabels } from './infer.js'
import { names } from './tables.js'
import { diggyKeys } from './profile.js'
import { contribution } from './submission.js'
import { endpoint, shareSample } from './share-sample.js'
import { key as saveKey } from './saved.js'
const $ = (id) => document.getElementById(id)
const paths = {
  help: 'M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2.2m0 3v.1 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  close: 'M5 5l14 14M19 5 5 19',
  swap: 'M3 7h17l-4-4m5 14H4l4 4',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  user: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21a8 7 0 0 1 16 0',
  photo: 'M3 6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM3 16l5-5 4 4 3-3 6 6M15 8h2m-1-1v2',
  share: 'M12 16V3m-5 5 5-5 5 5M4 13v7h16v-7',
  tick: 'M14 2 4 14h7l-1 8 10-13h-7Z',
}
function icon(k, size = 17) {
  return `<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`
}
for (const el of document.querySelectorAll('[data-icon]'))
  el.outerHTML = icon(el.dataset.icon, el.dataset.icon === 'lock' ? 14 : 17)
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })
const badge = (k) =>
  `<span class="item"><i aria-hidden="true" class="dot ${k}">${k === 'bank' ? icon('tick', 13) : labels[k][0]}</i>${labels[k]}</span>`
const heading = (s) => (s === 'before' ? 'Before' : 'After')
const dataKeys = Object.keys(labels),
  allKeys = [...dataKeys, ...Object.keys(contextLabels)]
const field = (s, k) => $(s + '-' + k)
const modal = $('modal'),
  content = $('body')
function show(title, html) {
  $('modalTitle').textContent = title
  content.innerHTML = html
  $('msg').textContent = ''
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function close() {
  modal.close()
}
$('close').onclick = close
modal.onclose = () => {
  if (!modal.open) content.replaceChildren()
}
function choose(accept, read) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.hidden = true
  ;(modal.open ? modal : document.body).append(input)
  input.oncancel = () => input.remove()
  input.onchange = () => {
    const file = input.files[0]
    input.remove()
    if (file) read(file)
  }
  input.click()
}
const imageTypes = 'image/png,image/jpeg,image/webp'
const initial = () => ({ values: {}, url: null, note: 'Add screenshot' })
let shots = { before: initial(), after: initial() },
  samples = [],
  profile = {}
const jobs = new Set()
let readerOnly = false,
  manual = false

// A game export contains bonuses only. Never substitute the example build.
function savedBuild() {
  try {
    const current = JSON.parse(localStorage.getItem(saveKey))
    if (!current || current.source === 'Example' || current.exampleBuild) return null
    return imported(JSON.stringify({ format: 'iom-tools/1', profile: current }))
  } catch {
    return null
  }
}
const missingSetup = () => setupPrompt(profile, readerOnly)
function updateSetup() {
  const locked = !!samples.length
  const full = profile.base?.kind === 'backup'
  const replayable = full && !profile.base.unverified?.length
  const saved = savedBuild()
  const need = missingSetup()
  const started = !!Object.keys(profile).length
  $('playerUploads').hidden = locked || readerOnly || full
  document.querySelector('#profile [data-paste-image]').hidden = $('playerUploads').hidden
  $('setupHint').textContent = locked
    ? replayable
      ? 'This build stays fixed for every sample in this batch.'
      : 'Readings only. This batch does not include a replayable build.'
    : readerOnly
      ? 'Reader test only. These samples can check readings but cannot validate a build.'
      : full
        ? replayable
          ? 'Your saved build includes stats, upgrades and cards. Check it matches your current dig.'
          : 'Confirm outstanding upgrades in My Game before using this build for replay.'
        : saved
          ? 'Use My Game for a simulation replay. Game JSON and screenshots alone can check readings, but leave out upgrades.'
          : 'For a replay, set up My Game or import an IOM Tools backup. To check the reader, add game JSON, miner stats and cards.'
  $('useGame').hidden = !saved || locked || full || readerOnly
  $('useGame').textContent = saved ? 'Use My Game · Lv ' + saved.level : 'Use My Game'
  $('skipProfile').hidden = locked || (started && !readerOnly)
  $('skipProfile').textContent = readerOnly ? 'Add player setup' : 'Test the reader only'
  $('profileLabel').textContent = locked
    ? 'Locked'
    : readerOnly
      ? 'Reader only'
      : need
        ? [profile.base, profile.screen, profile.cards].filter(Boolean).length + ' / 3'
        : replayable
          ? 'Replay ready'
          : 'Readings only'
  $('profileLabel').className = need || !replayable ? 'tag' : 'tag ok'
  $('profileText').textContent = readerOnly
    ? 'No build attached'
    : (need === 'Review your setup' ? 'Ready to check' : need) ||
      (profile.level ? 'Arch level ' + profile.level : 'Setup attached')
  $('setup').hidden = readerOnly || !started
  $('setup').className = need === 'Review your setup' ? 'primary' : 'outline'
  $('setup').textContent = locked
    ? 'View player data'
    : need === 'Review your setup'
      ? 'Review setup'
      : 'Edit setup'
  $('profileOnly').hidden = locked || !!need || !started
  if (!$('playerUploads').hidden)
    inputTiles(
      $('playerUploads'),
      {
        json: full
          ? 'Backup included'
          : profile.base &&
            Object.keys(profile.base.bonuses).filter((k) => !diggyKeys.includes(k)).length +
              ' bonuses read',
        stats: profile.screen
          ? Object.keys(profile.screen).length + ' values read'
          : full && 'In backup',
        cards: profile.cards
          ? Object.values(profile.cards).filter((v) => v != null).length + ' of 28 read'
          : full && 'In backup',
      },
      receiveFile,
      (busy) => {
        if (busy) jobs.add('player')
        else jobs.delete('player')
        for (const id of ['setup', 'useGame', 'skipProfile', 'profileOnly']) $(id).disabled = busy
        refresh()
      },
    )
}
function receiveFile(kind, value) {
  if (samples.length) return
  if (kind === 'json') {
    const base = imported(value)
    if (base.kind === 'backup') {
      // A full backup replaces a partial setup only after explicit review.
      return confirmBuild(base)
    }
    if (profile.base?.kind === 'backup') profile = {}
    // A fresh game export does not contain these manually reviewed spell values.
    for (const k of diggyKeys) {
      const value = profile.base?.bonuses[k]
      if (value !== undefined) base.bonuses[k] = value
    }
    profile.base = base
    profile.version = base.version ?? profile.version
  } else if (kind === 'stats') {
    Object.assign(profile, {
      screen: value,
      confirmed: { ...value },
      checkedStats: false,
      level: value.level ?? profile.level,
      enrage: null,
    })
  } else {
    Object.assign(profile, { cardScan: value, cards: { ...value }, verifiedCards: false })
  }
  updateSetup()
  refresh()
}
function confirmBuild(base) {
  const check = backupCheck(base)
  show(
    'Use this build?',
    '<p>Arch level ' +
      base.level +
      ' · Stage ' +
      base.record +
      ' · Ascension ' +
      base.asc +
      ' · Max stamina ' +
      fmt(check.stamina) +
      '</p><p>' + check.split + '</p>' +
      '<p>Use this build, including its cards and upgrades, in place of any setup in this tab. Your saved game stays unchanged.</p>' +
      (base.unverified?.length
        ? '<p>' + base.unverified.length + ' upgrades still need checking in My Game.</p>'
        : '') +
      '<button class="primary" id="applyBuild">Use this build</button>',
  )
  $('applyBuild').onclick = () => {
    profile = { base, level: base.level, asc: base.asc }
    readerOnly = false
    close()
    updateSetup()
    refresh()
  }
}
$('useGame').onclick = () => {
  const base = savedBuild()
  if (base) confirmBuild(base)
  else updateSetup()
}
$('skipProfile').onclick = () => {
  readerOnly = !readerOnly
  updateSetup()
  refresh()
}
window.addEventListener('storage', (e) => {
  if (e.key === saveKey && !jobs.has('player')) updateSetup()
})

function resetSide(s) {
  if (shots[s].url) URL.revokeObjectURL(shots[s].url)
  shots[s] = initial()
  for (const k of allKeys) field(s, k).value = ''
  $('burnBuild').value = ''
  $('xpToggle').checked = false
}
function paintShot(s) {
  const shot = shots[s],
    box = $('drop-' + s),
    title = heading(s)
  box.classList.toggle('filled', !!shot.url)
  box.innerHTML = `<button aria-label="${title} screenshot" ${jobs.has(s) ? 'disabled' : ''}>${shot.url ? '' : icon('photo', 21)}${title}<small></small></button>`
  box.querySelector('small').textContent = shot.note
  imageTarget(box.querySelector('button'), title, (files) => loadShot(s, files[0]))
  box.querySelector('button').onclick = () => choose(imageTypes, (f) => loadShot(s, f))
  if (!shot.url) box.insertAdjacentHTML('beforeend', helpButton(s))
  if (shot.url) {
    if (shot.strip) box.prepend(shot.strip)
    box.insertAdjacentHTML(
      'beforeend',
      '<div class="tools"><button class="plain">View</button><button class="plain">Remove</button></div>',
    )
    const [view, clear] = box.querySelectorAll('.tools button')
    view.onclick = () => {
      show(title + ' capture', '<img class="view" alt="Local capture">')
      content.querySelector('img').src = shot.url
    }
    clear.onclick = () => {
      resetSide(s)
      paintShot(s)
      refresh()
    }
  }
}
async function loadShot(s, file) {
  if (jobs.has(s) || modal.open) return
  jobs.add(s)
  resetSide(s)
  const shot = shots[s]
  shot.note = 'Reading…'
  paintShot(s)
  refresh()
  try {
    let size = ''
    const data = await pixels(file,{digsite:true,info:({width,height,mode})=>{size=width+' × '+height+' · '+mode+' · '}})
    const { values, y, context } = captureFrom(data)
    shot.url = URL.createObjectURL(file)
    shot.values = values
    if (Object.keys(values).length >= 2) {
      const strip = document.createElement('canvas')
      strip.width = 505
      strip.height = 85
      strip.className = 'strip'
      strip.getContext('2d').putImageData(new ImageData(data, 709), -135, 5 - y)
      shot.strip = strip
    }
    for (const k of allKeys) field(s, k).value = values[k] || context?.[k] || ''
    $('burnBuild').value = ''
    $('xpToggle').checked = sameLevel(pair())
    shot.note = size + (values.bank ? Object.keys(values).length + ' values read' : 'Check Banked Seconds')
    if (!values.bank) manual = true
  } catch {
    shot.note = 'Try a full-width screenshot'
    manual = true
  } finally {
    jobs.delete(s)
    paintShot(s)
    refresh()
  }
}
function init() {
  for (const [k, name] of Object.entries(contextLabels)) {
    $('contextRows').insertAdjacentHTML(
      'beforeend',
      `<div class="row"><span class="item">${name}${k === 'speedPool' ? ' ' + helpButton('speed') : ''}</span>${stages.map((s) => `<input id="${s}-${k}" inputmode="text" maxlength="22" autocomplete="off" placeholder="—" aria-label="${heading(s)} ${name}">`).join('')}</div>`,
    )
  }
  $('contextRows').oninput = ({target}) => {
    if (target.id.endsWith('-level')) $('burnBuild').value = ''
    refresh()
  }
  for (const k of dataKeys) {
    $('matrix').insertAdjacentHTML(
      'beforeend',
      `<div id="r-${k}" class="row">${badge(k)}
 ${stages.map((s) => `<input inputmode="text" autocomplete="off" placeholder="—" maxlength="22" id="${s}-${k}" aria-label="${heading(s)} ${labels[k]}" aria-describedby="e-${k}">`).join('')}
 <output id="out-${k}"></output></div><div id="e-${k}" class="error"></div>`,
    )
  }
  for (const s of stages) {
    const box = document.createElement('div')
    box.className = 'drop'
    box.id = 'drop-' + s
    $('captures').append(box)
    box.ondragover = (e) => {
      e.preventDefault()
      box.classList.add('active')
    }
    box.ondragleave = () => box.classList.remove('active')
    box.ondrop = (e) => {
      e.preventDefault()
      box.classList.remove('active')
      if (e.dataTransfer.files[0]) loadShot(s, e.dataTransfer.files[0])
    }
    paintShot(s)
  }
  refresh()
}
function readings(s) {
  return Object.fromEntries(allKeys.map((k) => [k, field(s, k).value.trim()]))
}
function pair() {
  const p = { before: readings('before'), after: readings('after'), sameLevel: $('xpToggle').checked }
  if (isLevelUp(p)) {
    p.sameLevel = false
    if ($('burnBuild').value) p.levelUp = $('burnBuild').value
  }
  return p
}
function rates(rows) {
  const items = measures.filter((k) => rows[k]?.per1000 != null)
  return items.length
    ? '<p>Yield per 1,000 net banked seconds</p>' +
        items
          .map(
            (k) =>
              `<div class="line">${badge(k)}<b>${rows[k].rateApproximate ? '≈ ' : ''}${fmt(rows[k].per1000)}</b></div>`,
          )
          .join('')
    : ''
}
function refresh() {
  const p = pair(),
    { rows, errors, warnings, ready: valid } = compare(p)
  const up = isLevelUp(p)
  $('sameBar').hidden = up
  $('levelQuestion').hidden = !up
  if (!up) $('burnBuild').value = ''
  if (up && !p.levelUp) errors.context = 'Confirm whether your build changed.'
  const ready = valid && !errors.context
  const showReadings = manual || stages.every((s) => shots[s].url || p[s].bank)
  $('readings').hidden = !showReadings
  $('metrics').hidden = !rows.bank
  $('manual').hidden = showReadings
  $('swap').hidden = !showReadings
  $('contextNote').textContent = errors.context
    ? 'Check readings'
    : sameLevel(p)
      ? 'Same level · ' + p.before.level
      : p.before.level && p.after.level
        ? 'Check XP level'
        : 'Optional'
  if (errors.context) warnings.push(errors.context)
  if (up) $('contextNote').textContent = p.before.level + ' → ' + p.after.level
  if (p.levelUp === 'changed') warnings.push('Build changed. Excluded from sim comparisons.')
  if (
    p.before.bank &&
    p.after.bank &&
    p.before.xp &&
    p.after.xp &&
    !p.sameLevel &&
    (!p.before.level || !p.after.level)
  )
    warnings.push('Confirm the level stayed the same to include XP.')
  $('r-xp').hidden = !p.sameLevel && !up
  for (const k of dataKeys) {
    const r = rows[k],
      out = $('out-' + k)
    const msg = p.before[k] && p.after[k] ? errors[k] : ''
    out.className = r?.delta == null ? 'empty' : ''
    out.textContent =
      r?.delta == null
        ? '—'
        : (r.abbreviated || r.rollover ? '≈ ' : '') +
          (k === 'bank' ? '−' : '+') +
          (r.delta >= 1e6 ? fmt(r.delta / 1e6) + 'm' : fmt(r.delta))
    $('e-' + k).textContent = msg || ''
    $('r-' + k).classList.toggle('invalid', !!msg)
    for (const s of stages) field(s, k).disabled = jobs.has(s)
  }
  $('precision').textContent = warnings.join(' ')
  $('conditionsText').textContent =
    $('mode').selectedOptions[0].text +
    ' · ' +
    { none: 'no taps', some: 'manual taps', unknown: 'taps unknown' }[$('taps').value]
  const error = Object.keys(errors)[0]
  $('net').textContent = rows.bank
    ? (rows.bank.abbreviated ? '≈ ' : '') + fmt(rows.bank.delta)
    : '—'
  $('rates').innerHTML = rates(rows)
  $('advice').textContent = jobs.size
    ? 'Reading on device…'
    : ready
      ? 'Check the readings before saving.'
      : !p.before.bank && !p.after.bank
        ? 'Enter the bank counter from each capture and at least one reward pair.'
        : error
          ? (labels[error] || 'Digsite') + ' · ' + errors[error]
          : 'Add at least one measurable reward pair.'
  const missing = missingSetup()
  if (missing && !jobs.size) $('advice').textContent = missing + ' in step 1.'
  else if (!showReadings && !jobs.size)
    $('advice').textContent = 'Add both Digsite screenshots to check your results.'
  if (samples.length >= 8)
    $('advice').textContent = 'Batch full. Save your report and start a new session.'
  $('add').disabled = !ready || !!missing || !!jobs.size || samples.length >= 8
  if (missing === 'Review your setup' && !jobs.size) $('add').disabled = false
  $('add').textContent = missing === 'Review your setup' ? 'Review setup' : 'Review sample'
  $('add').onclick = missing === 'Review your setup' ? showSetup : review
  $('state').textContent = jobs.size
    ? 'Reading'
    : missing
      ? 'Waiting'
      : ready
        ? 'Ready'
        : showReadings
          ? 'Incomplete'
          : 'Waiting'
  $('state').className = !missing && ready ? 'tag ok' : 'tag'
  $('swap').disabled = $('clear').disabled = !!jobs.size
  $('sampleNo').hidden = !showReadings && !samples.length
  $('sampleNo').textContent = String(samples.length + 1).padStart(2, '0')
  $('batch').hidden = !samples.length
  $('batchCount').textContent = samples.length + ' saved sample' + (samples.length === 1 ? '' : 's')
  $('batchText').textContent = 'In this tab only. Review & submit or download before closing.'
}
$('matrix').oninput = refresh
$('burnBuild').onchange = refresh
$('xpToggle').onchange = refresh
$('conditions').onchange = refresh
$('swap').onclick = () => {
  const p = pair()
  const prev = shots.before
  shots.before = shots.after
  shots.after = prev
  for (const s of stages) {
    paintShot(s)
    for (const key of allKeys) field(s, key).value = p[s === 'after' ? 'before' : 'after'][key]
  }
  refresh()
}
$('manual').onclick = () => {
  manual = true
  refresh()
  field('before', 'bank').focus()
}
function prepareNew() {
  manual = false
  updateSetup()
  for (const side of stages) {
    resetSide(side)
    paintShot(side)
  }
  $('seconds').value = ''
  $('burnBuild').value = ''
  $('xpToggle').checked = false
  refresh()
}
function continueFromLast() {
  const last = samples.at(-1)
  if (!last) return
  for (const [k, row] of Object.entries(last.rows)) field('before', k).value = row.after
  for (const [k, value] of Object.entries(last.digsite.after)) field('before', k).value = value
  shots.before.values = { ...last.reader.after }
  shots.before.note = 'Previous result · tap to replace'
  paintShot('before')
  close()
  refresh()
  $('captures').scrollIntoView({ block: 'center' })
}
function review() {
  if (missingSetup() || jobs.size) return
  const raw = $('seconds').value.trim()
  if (raw && (!/^\d{1,6}(\.\d{1,3})?$/.test(raw) || +raw <= 0)) {
    $('conditions').open = true
    $('seconds').focus()
    $('advice').textContent = 'Enter positive elapsed seconds or leave blank.'
    return
  }
  const entry = sample(
    pair(),
    { before: shots.before.values, after: shots.after.values },
    { mode: $('mode').value, taps: $('taps').value, seconds: raw ? +raw : null },
  )
  if (
    profile.level &&
    (entry.levelUp ? [entry.digsite.before] : Object.values(entry.digsite)).some((x) => x.level && +x.level !== profile.level)
  ) {
    show(
      'Check your level',
      '<p>The setup and captures show different levels. Check your setup or start a new session.</p>',
    )
    return
  }
  if (duplicate(samples, entry)) {
    show('Already recorded', '<p>These bank readings match a saved sample. Check the captures.</p>')
    return
  }
  const check = backupCheck(profile.base, entry.levelUp === 'changed' ? { before: entry.digsite.before } : entry.digsite)
  if (check?.mismatch) {
    const [before, after] = check.observed.map((n) => n == null ? '—' : fmt(n))
    show(
      'Check max stamina',
      `<p>Build <b>${fmt(check.stamina)}</b> · Before <b>${before}</b> · After <b>${after}</b></p>
       <p>${check.split}</p>
       <p>Check the Digsite readings and the build you used. You can also review this pair separately without attaching your build or changing your saved samples.</p>
       <div class="actions"><button class="primary" id="checkStamina">Check readings</button>
       <button class="outline" id="readerPair">Review as reader only</button></div>`,
    )
    $('checkStamina').onclick = () => {
      close()
      $('context').open = true
      field(check.observed[0] != null && check.observed[0] !== check.stamina ? 'before' : 'after', 'maxStamina').focus()
    }
    $('readerPair').onclick = () => showReport(packet({}, [entry]), false, true)
    return
  }
  // Keep grouped numbers such as 1,081 comparable to the build in Model Lab.
  if (check) stages.forEach((side, i) => {
    if (check.observed[i] != null) entry.digsite[side].maxStamina = String(check.observed[i])
  })
  const overlap = coveredWindows([...samples, entry]).size > coveredWindows(samples).size
  show(
    'Review sample',
    `<p>${$('conditionsText').textContent} · ${fmt(entry.rows.bank.delta)} net banked seconds</p>
 <div class="report">${Object.entries(entry.rows)
   .map(([k, r]) => `<div class="line">${badge(k)}<span>${r.before} → ${r.after}</span></div>`)
   .join('')}</div>
 ${overlap ? '<p role="status">This overlaps an earlier capture. The report keeps both readings and counts the shared time once.</p>' : ''}
 <p>${profile.base?.kind === 'backup' && !profile.base.unverified?.length ? 'Build included for replay.' : 'Readings only. For a simulation replay, use a confirmed My Game build or full backup before saving.'} ${samples.length ? '' : 'The setup locks when you save the first sample.'}</p>
 <label class="check"><input type="checkbox" id="approve">I checked the readings and XP level, kept my build unchanged and spent no rewards between captures.</label>
 <div class="actions"><button class="outline" id="back">Back</button><button class="primary" id="keep" disabled>Save sample</button></div>`,
  )
  $('approve').onchange = () => ($('keep').disabled = !$('approve').checked)
  $('back').onclick = close
  $('keep').onclick = () => {
    samples.push(entry)
    prepareNew()
    shareReport(true)
  }
}
function shareReport(offerContinue = false) {
  showReport(packet(profile, samples), offerContinue === true)
}
function showReport(report, offerContinue, separate = false) {
  const { profile, windows: samples } = report
  const overlaps = coveredWindows(samples)
  const json = JSON.stringify(report, null, 2)
  const file = new File([json], samples.length ? 'IOM-dig-samples.json' : 'IOM-setup.json', {
    type: 'application/json',
  })
  const canShare = navigator.canShare?.({ files: [file] })
  const summary = report.pooledByCondition
    .map((g) => {
      const html = rates(g.displayed)
      return html ? '<p>' + g.mode + ' · manual taps ' + g.manualTaps + '</p>' + html : ''
    })
    .join('')
  show(
    separate ? 'Reader-only report' : samples.length ? 'Sample report' : 'Player setup report',
    `<p>${separate ? 'One pair · no build attached · separate from your saved samples' : (samples.length ? samples.length + ' sample' + (samples.length === 1 ? '' : 's') + ' in this tab · ' : 'Setup only · ') + (Object.keys(profile).length ? 'setup included' : 'no setup')}</p>
 ${overlaps.size ? '<p role="status">Some captures cover the same burn. Totals count that time once. All readings stay in your file.</p>' : ''}
 ${summary ? '<div class="report">' + summary + '<p>≈ includes abbreviated readings. Unresolved gains are excluded.</p></div>' : samples.length ? '<p>Abbreviated results are saved separately.</p>' : ''}
 <div id="submitArea"></div>
 <p>Download a personal copy with your readings, corrections, test settings and any setup you added.</p>
 <details><summary>Preview data</summary><pre id="json"></pre></details>
 <div class="actions">${canShare ? '<button class="primary" id="share">Share file</button>' : ''}<button class="${canShare ? 'outline' : 'primary'}" id="save">Download JSON</button><button class="outline" id="copy">Copy data</button></div>
 <div class="actions">${offerContinue && samples.length < 8 ? '<button class="primary" id="reuse">Use After as next Before</button>' : ''}<button class="outline" id="another">${separate ? 'Back to readings' : samples.length ? '+ Another sample' : 'Back to samples'}</button></div>`,
  )
  $('json').textContent = json
  if ($('reuse')) $('reuse').onclick = continueFromLast
  if (samples.length) offerSubmission($('submitArea'), profile, samples)
  $('another').onclick = () => {
    close()
    $('captures').scrollIntoView({ block: 'center' })
  }
  if (canShare)
    $('share').onclick = async () => {
      try {
        await navigator.share({ files: [file], title: 'IOM dig samples' })
      } catch (e) {
        if (e.name !== 'AbortError')
          $('msg').textContent = 'Share unavailable. Download the JSON instead.'
      }
    }
  $('save').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    $('msg').textContent = 'Check Downloads for ' + file.name + '.'
  }
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report))
      $('msg').textContent = 'Copied. Paste it into your message.'
    } catch {
      $('json').parentElement.open = true
      $('msg').textContent = 'Copy the report from the preview.'
    }
  }
}
$('send').onclick = shareReport
$('list').onclick = () => {
  show(
    'Saved in this tab',
    samples
      .map(
        (s, i) =>
          `<div class="line"><span>${i + 1}. ${s.rows.bank.before} → ${s.rows.bank.after} banked seconds</span><button class="plain" data-remove="${i}">Remove</button></div>`,
      )
      .join(''),
  )
  content.querySelectorAll('[data-remove]').forEach(
    (btn) =>
      (btn.onclick = () => {
        samples.splice(+btn.dataset.remove, 1)
        refresh()
        close()
      }),
  )
}
$('clear').onclick = () => {
  show(
    'Reset session?',
    '<p>This removes all samples, setup and captures in this tab. Download your report first.</p><button class="primary" id="reset">Reset session</button>',
  )
  $('reset').onclick = () => {
    samples = []
    profile = {}
    readerOnly = false
    $('mode').value = 'rabbit'
    $('taps').value = 'none'
    prepareNew()
    close()
  }
}

function showSetup() {
  if (samples.length) {
    show(
      'Player setup',
      '<p>Setup is fixed for these samples. Export before starting a different build.</p><pre id="setupData"></pre>',
    )
    $('setupData').textContent = JSON.stringify(profile, null, 2)
    return
  }
  const draft = structuredClone(profile)
  show(
    'Player setup',
    `<p>Check your readings. Edit any mistakes before applying.</p>
    <div id="scanned"></div><div id="cardTable"></div>
    <details id="extra"><summary>Build details &amp; stat points</summary>
    <div class="fields"><label>Game version<input id="version" placeholder="v2.2.66"></label><label>Arch level<input inputmode="numeric" id="level" placeholder="Optional"></label>
    <label>Ascension<select id="asc"><option value="">Unknown</option><option value="0">None</option><option value="1">I</option><option value="2">II</option></select></label></div>
    ${draft.base ? diggyFields(draft.base.bonuses) : ''}
    <details id="split"><summary>Allocated points <small id="splitNote">Optional</small></summary><div id="points" class="fields"></div></details></details>
    <details><summary>Preview setup data</summary><pre id="included"></pre></details>
    <div class="actions"><button class="outline" id="wipe">Remove setup</button><button class="primary" id="saveSetup">Apply setup</button></div>`,
  )
  const owner = $('saveSetup')
  function preview() {
    $('included').textContent = JSON.stringify(draft, null, 2)
  }
  function render() {
    if (draft.base)
      bindDiggy(content, (values) => {
        Object.assign(draft.base.bonuses, values)
        preview()
      })
    $('version').value = draft.version ?? ''
    const locked = draft.base?.kind === 'backup'
    const points = locked ? draft.base.stats : draft.allocation || []
    $('splitNote').textContent = locked ? 'From backup' : points.length ? 'Entered' : 'Optional'
    $('points').replaceChildren()
    names.forEach((name, i) => {
      const label = document.createElement('label'),
        input = document.createElement('input')
      label.textContent = i === 3 ? 'Intellect' : name
      input.inputMode = 'numeric'
      input.value = points[i] ?? ''
      input.disabled = locked
      input.placeholder = '—'
      label.append(input)
      $('points').append(label)
    })
    $('level').value = draft.level ?? ''
    $('level').disabled = locked || !!draft.screen?.level
    $('asc').disabled = locked
    $('asc').value = draft.asc ?? ''
    $('scanned').innerHTML = draft.screen
      ? `<h3>Stats · ${Object.keys(draft.screen).length} readings</h3>
    <label>Enrage <select class="select" id="rage"><option value="">Unsure</option><option value="on">Active</option><option value="off">Inactive</option></select></label><p>Check the first ability in the screenshot. A remaining charge count above the timer means Enrage is active. Leave this on Unsure if you can’t tell.</p>
    <details open><summary>Check readings</summary><div class="fields">${Object.entries(
      draft.screen,
    )
      .map(
        ([k, v]) =>
          `<label>${statLabels[k]?.slice(0, 2).join(' ') || (k === 'level' ? 'Arch level' : 'Highest stage')}<input inputmode="decimal" data-stat="${k}" value="${draft.confirmed[k] ?? ''}"></label>`,
      )
      .join(
        '',
      )}</div></details><label class="check actions"><input type="checkbox" id="checkedStats">I checked the stats and corrected any errors.</label>`
      : ''
    if (draft.screen) {
      $('checkedStats').checked = !!draft.checkedStats
      $('rage').value = draft.enrage || ''
      $('rage').onchange = () => {
        draft.enrage = $('rage').value || null
        preview()
      }
      for (const el of content.querySelectorAll('[data-stat]')) {
        el.oninput = () => {
          $('checkedStats').checked = false
          const valid = /^\d{1,9}(\.\d{1,4})?$/.test(el.value)
          el.setCustomValidity(el.value && !valid ? 'Use a number or leave blank.' : '')
          draft.confirmed[el.dataset.stat] = valid ? +el.value : null
          if (el.dataset.stat === 'level') $('level').value = el.value
          preview()
        }
      }
    }
    if (draft.cards) {
      $('cardTable').innerHTML =
        '<h3>Block cards</h3><label class="access-toggle"><input type="checkbox" id="allowInfernal">Infernal Arch cards unlocked</label><div id="cardReview"></div>' +
        '<label class="check actions"><input type="checkbox" id="checkedCards">I checked all the card grades.</label>'
      const owned = { ...draft.cards }
      const access = $('allowInfernal')
      const syncLimits = () => {
        const asc = $('asc').value === '' ? null : +$('asc').value
        access.closest('label').hidden = asc === 0
        access.disabled = Object.values(draft.cards).includes(4)
        if (access.disabled) access.checked = true
        limitCards(
          $('cardReview'),
          asc,
          draft.confirmed?.record || draft.screen?.record,
          access.checked,
          owned,
        )
      }
      access.onchange = syncLimits
      $('asc').onchange = syncLimits
      content.querySelector('[data-stat="record"]')?.addEventListener('input', syncLimits)
      cardReview($('cardReview'), draft.cards, () => {
        syncLimits()
        $('checkedCards').checked = false
        preview()
      })
      syncLimits()
      $('checkedCards').checked = !!draft.verifiedCards
    }
    preview()
  }
  function sync() {
    const level = $('level').value.trim(),
      v = $('version').value.trim()
    const points = Array.from($('points').querySelectorAll('input'), (el) => el.value.trim())
    if (draft.base?.kind !== 'backup' && points.some(Boolean)) {
      if (points.some((x) => !/^\d{1,2}$/.test(x))) {
        $('split').open = true
        throw Error('Enter every allocation, including zero, or leave all seven blank.')
      }
      draft.allocation = points.map(Number)
    } else delete draft.allocation
    if (v && !version.test(v)) throw Error('Check the game version, for example v2.2.66.')
    if (level && !/^[1-9]\d{0,2}$/.test(level))
      throw Error('Enter an Archaeology level from 1 to 999.')
    const invalidRank = content.querySelector('.diggy input:invalid')
    if (invalidRank) {
      $('extra').open = true
      invalidRank.reportValidity()
      throw Error('Check the Diggy spell level and potency rank.')
    }
    for (const e of content.querySelectorAll('[data-stat]'))
      if (!e.checkValidity()) throw Error('Check the stat readings.')
    if (
      draft.base?.kind === 'backup' &&
      (+level !== draft.base.level || $('asc').value !== String(draft.base.asc))
    )
      throw Error('The backup level or ascension differs. Use a matching backup or remove setup.')
    if (level) draft.level = +level
    else delete draft.level
    if (v) draft.version = v
    else delete draft.version
    if ($('asc').value !== '') draft.asc = +$('asc').value
    else delete draft.asc
    if (draft.confirmed) {
      draft.confirmed.level = draft.level ?? null
      draft.checkedStats = $('checkedStats').checked
    }
    if (draft.cards) draft.verifiedCards = $('checkedCards').checked
  }
  $('wipe').onclick = () => {
    profile = {}
    updateSetup()
    refresh()
    close()
  }
  owner.onclick = () => {
    try {
      sync()
      if (draft.screen && !draft.checkedStats)
        throw Error('Review the stats, then confirm the readings.')
      if (draft.cards && (!draft.verifiedCards || Object.values(draft.cards).includes(null)))
        throw Error('Review the grades and confirm your card grid.')
      if (
        draft.cards &&
        draft.base?.kind === 'backup' &&
        slots.some((k) => draft.cards[k] !== draft.base.cards[k])
      )
        throw Error(
          'Card grades differ from the backup. Verify the grid or start a separate setup.',
        )
      profile = draft
      updateSetup()
      close()
      refresh()
    } catch (e) {
      if (/allocation|Ascension|version|level from/.test(e.message)) $('extra').open = true
      $('msg').textContent = e.message
      $('msg').scrollIntoView({ block: 'nearest' })
    }
  }
  render()
}
$('setup').onclick = showSetup
$('profileOnly').onclick = shareReport
$('help').onclick = () =>
  show(
    'How to test',
    `<ol>
<li>Use My Game or an IOM Tools backup. Otherwise paste the stats export from your clipboard, then add screenshots of miner stats and the fixed-order Archaeology card grid. Turn on “Show unowned and completed cards” before taking the screenshot.</li>
<li>Take a full-width screenshot with Banked Seconds and balances visible. You can start mid-dig.</li>
<li>Use rabbit mode for about 20,000 banked seconds if available. Avoid upgrades, purchases, build changes and manual taps.</li>
<li>Stop fast-forward and capture the same screen straight away. Add both images here.</li>
<li>Check each reading, keeping any k or M suffix. Leave both inputs empty for any hidden reward. Enter both Arch levels if you levelled up.</li>

<li>Review and save. Use After as next Before to continue the same build with one more screenshot. Submit only when ready.</li></ol>
<p>Rates use the net drop in Banked Seconds. Automatic gains or attacks in real time can change that number. The Speed Mod Pool is a separate counter.</p>`,
  )
$('privacy').onclick = () =>
  show(
    'Data & privacy',
    `<p>The reader runs on your device. Images are held for review and released when you remove them, save a sample or reset. Nothing is automatically submitted.</p>
<p>This tab keeps the readings and any setup you choose to include. Review the JSON before sending it. Build details could make your profile recognizable. The tool leaves out your raw save, device identifier and screenshots. Names are optional.</p>
<p>Submitting sends the previewed readings and settings to IOM Tools for private review on Cloudflare. If you request public credit, your Discord username is stored separately. After approval it can appear on the Thank you page. Your build and individual results stay private. Cloudflare processes network requests. Only submit if you agree to keep a research copy with the team. Closing this tab clears the test session. Your separate My Game save remains on this device.</p>`,
  )
init()
updateSetup()

let available = false
async function getCounts() {
  try {
    const res = await fetch(endpoint, {
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) throw Error()
    const { pending, accepted, excluded } = await res.json()
    if (![pending, accepted, excluded].every((n) => Number.isSafeInteger(n) && n >= 0))
      throw Error()
    $('progress').textContent =
      fmt(pending) + ' pending · ' + fmt(accepted) + ' accepted · ' + fmt(excluded) + ' excluded'
    available = true
  } catch {
    $('progress').textContent = 'Offline · save a JSON report for later'
    available = false
  }
}
$('refreshCounts').onclick = getCounts
getCounts()
function offerSubmission(area, profile, samples) {
  if (!available) {
    area.textContent =
      'Collection is offline. Download your report or refresh community progress and reopen this report.'
    return
  }
  let payload
  try {
    if (samples.some((s) => backupCheck(profile.base, s.digsite)?.mismatch)) {
      area.textContent = 'The saved build and Digsite max stamina differ. Check your build before submitting.'
      return
    }
    payload = contribution(profile, samples)
  } catch {
    area.textContent =
      'For online review use at least 1,000 net banked seconds per sample and a matching setup. You can always download your report.'
    return
  }
  shareSample(area, payload, { onReceived: getCounts })
}
