import { forecast, measured, differences } from './field-check.js'
import { labels, contextLabels, stages, imported } from './pilot-data.js'
import { captureFrom, pixels } from './pilot-read.js'
import { imageTarget } from './paste.js'
import { helpButton } from './intake.js'
import { icon } from './icons.js'
import { shareSample } from './share-sample.js'
import { keys } from './tables.js'
import { player } from './player.js'
import { digs } from './accuracy.js'
import { toolkitVersion } from './community-rules.js'

const draftKey = 'iom-tools:dig-check:' + toolkitVersion
const fields = { ...labels, ...contextLabels }
const heading = (side) => (side === 'before' ? 'Before' : 'After')
const own = (profile) => profile.source !== 'Example' && !profile.exampleBuild
const format = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, notation: 'compact' })
const amount = (n) => format.format(n)
const percent = (n) =>
  n == null
    ? '—'
    : Math.abs(n) < 0.05
      ? '0%'
      : (n > 0 ? '+' : '') + n.toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%'

// Persist just the numbers for this tab. Never restore permissions, a name,
// files, or readings against a different profile.
function signature(p) {
  return JSON.stringify(imported(JSON.stringify({ format: 'iom-tools/1', profile: p })))
}
let memory
function restore(p) {
  try {
    const draft = memory ?? JSON.parse(sessionStorage.getItem(draftKey))
    if (draft && draft.signature === signature(p)) return draft
  } catch {
    /* Storage is optional. */
  }
}
function store(draft) {
  memory = draft
  try {
    if (draft) sessionStorage.setItem(draftKey, JSON.stringify(draft))
    else sessionStorage.removeItem(draftKey)
  } catch {
    /* Changes remain in memory when browser storage is disabled. */
  }
}
export function comparisonLabel(profile) {
  const draft = own(profile) && restore(profile)
  document.querySelector('#compareDig small').textContent = draft
    ? draft.readings.before && draft.readings.after
      ? 'Review your comparison'
      : draft.readings.before
        ? 'Add your after screenshot'
        : 'Add your before screenshot'
    : 'Compare before & after screenshots'
}

function tile(side) {
  const title = heading(side)
  return `<div class="panel shot-tile">
    <div class="head"><strong>${title}</strong>${helpButton(side)}</div>
    <button type="button" class="choose-shot" aria-label="Upload ${side} screenshot">
      ${icon('upload')}<span>Upload</span>
    </button>
    <input type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="${title} screenshot">
    <button type="button" data-paste-image aria-label="Paste ${side} screenshot">${icon('copy')} Paste</button>
    <small role="status"></small>
  </div>`
}

function readingTable() {
  return `<table aria-label="Screenshot readings"><thead><tr><th>Digsite</th><th>Before</th><th>After</th></tr></thead>
    <tbody>${Object.entries(fields)
      .map(
        ([k, name]) =>
          `<tr><th scope="row">${name}</th>${stages
            .map(
              (side) =>
                `<td><input type="text" maxlength="22" autocomplete="off" spellcheck="false" placeholder="—"
          data-side="${side}" data-counter="${k}" aria-label="${heading(side)} ${name}"></td>`,
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`
}

function report(view, rates, prediction) {
  const { entry, warnings } = view
  const rows = differences(entry, rates)
  const bank = entry.rows.bank
  const approx = rows.some((r) => r.approximate)
  return `<div class="head"><h3>${bank.abbreviated ? '≈ ' : ''}${bank.delta.toLocaleString('en-US')} banked seconds</h3>
     <small>${prediction ? 'Search · ' + Number(prediction.n).toLocaleString('en-US') : 'Replay · ' + digs} digs</small></div>
    <table aria-label="Predicted and actual gains"><thead><tr><th>Gain</th><th>Predicted</th><th>Actual</th><th>Sim error</th></tr></thead>
      <tbody>${rows
        .map(
          ({ key, actual, predicted, approximate, error }) =>
            `<tr><th scope="row">${labels[key]}</th><td>${amount(predicted)}</td><td><b>${amount(actual)}</b></td><td>${approximate && error != null ? '≈' : ''}${percent(error)}</td></tr>`,
        )
        .join('')}</tbody></table>
    <small>+ means the sim ran high, − means low.${rows.some((r) => r.error == null) ? ' No percentage for zero gain.' : ''}
    ${approx ? '≈ uses rounded counters.' : ''}</small>
    ${warnings
      .filter((w) => !w.startsWith('Banked seconds are abbreviated'))
      .map((w) => '<p>' + w + '</p>')
      .join('')}`
}

export function openComparison({ profile, result, displayed, applied, modal }) {
  const title = 'Compare your results'
  const dialog = document.getElementById('dialog')
  if (!own(profile) || profile.pending?.length) {
    modal(
      title,
      `<p>${
        !own(profile)
          ? 'Save your own build in My Game to compare it with two Digsite screenshots.'
          : 'Confirm your remaining upgrades in My Game so the sim uses the right build.'
      }</p>
      <button class="primary" id="editBuild">Open My Game</button>`,
    )
    document.getElementById('editBuild').onclick = () => {
      dialog.close()
      location.hash = 'game'
    }
    return
  }
  const current = result?.current ?? applied
  const choices = [
    { label: 'Current', stats: profile.stats, prediction: current && forecast(current) },
  ]
  if (result && String(result.pick.stats) !== String(profile.stats)) {
    choices.push({
      label: result.better ? 'Recommended' : 'Candidate',
      stats: result.pick.stats,
      prediction: forecast(result.pick),
    })
  }
  const fresh = () => ({
    signature: signature(profile),
    choices,
    selected: Number(choices.length === 2 && displayed === result.pick && result.better),
    readings: {},
    scans: {},
  })
  let draft = restore(profile) ?? fresh()
  modal(
    title,
    `<div id="digCheck">
    <p class="check-intro">Add two Digsite screenshots. Images stay on this device.</p>
    <fieldset>
      <div class="head"><strong>Build used in game</strong><small>Lv ${profile.level}</small></div>
      <div class="tabs" role="group" aria-label="Build used in game"></div>
      <div class="check-split"></div>
      <button id="changeShots" type="button" hidden><span></span>Change shots</button>
      <div class="check-shots">${stages.map(tile).join('')}</div>
      <p class="check-tip">Spend about 20K banked seconds in rabbit mode. Keep the same build, with no manual taps or purchases.</p>
      <p id="checkProblem" role="alert"></p>
      <details id="readCheck"><summary>Check readings</summary>${readingTable()}</details>
    </fieldset>
    <div id="checkResults" aria-live="polite"></div>
    <div id="submitArea"></div>
    <button class="quiet" id="resetCheck">Start over</button>
  </div>`,
  )
  const root = document.getElementById('digCheck')
  const find = (s) => root.querySelector(s)
  const area = find('#submitArea'),
    out = find('#checkResults'),
    review = find('#readCheck')
  const reset = find('#resetCheck'),
    controls = find('fieldset'),
    tabs = find('.tabs')
  let worker,
    sent = false,
    expanded = false
  const jobs = new Set()
  const alive = () => root.isConnected && dialog.open
  const stop = () => {
    worker?.terminate()
    worker = null
  }
  dialog.addEventListener('close', stop, { once: true })
  const selected = () => draft.choices[draft.selected]
  const build = () => ({ ...profile, stats: selected().stats })
  const inputs = [...review.querySelectorAll('input')]
  function showChoice() {
    tabs.hidden = draft.choices.length < 2
    tabs.replaceChildren()
    draft.choices.forEach(({ label }, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.setAttribute('aria-pressed', String(i === draft.selected))
      button.onclick = () => {
        draft.selected = i
        showChoice()
        refresh()
        tabs.children[i].focus()
      }
      tabs.append(button)
    })
    const choice = selected()
    const split = find('.check-split')
    split.replaceChildren(
      ...keys.map((name, i) => {
        const stat = document.createElement('span')
        stat.textContent = name
        const points = document.createElement('b')
        points.textContent = choice.stats[i]
        stat.append(points)
        return stat
      }),
    )
    split.title = 'Max stamina ' + player(build()).stamina
  }
  function compact(done) {
    const button = find('#changeShots')
    const collapse = done && !expanded
    button.hidden = !collapse
    root.classList.toggle('checked-pair', collapse)
    if (collapse)
      button.querySelector('span').textContent =
        'Before ' + draft.readings.before.bank + ' → After ' + draft.readings.after.bank
  }
  find('#changeShots').onclick = () => {
    expanded = true
    compact(false)
    find('.choose-shot').focus()
  }
  function refresh() {
    stop()
    area.replaceChildren()
    out.replaceChildren()
    find('#checkProblem').textContent = ''
    const full = stages.every((s) => draft.readings[s])
    const started = stages.some((s) => draft.readings[s])
    reset.hidden = !started
    reset.disabled = jobs.size > 0
    review.hidden = !started
    if (started) store(draft)
    comparisonLabel(profile)
    for (const input of inputs)
      input.disabled = !draft.readings[input.dataset.side] || jobs.has(input.dataset.side)
    if (!full || jobs.size || sent) return compact(false)
    const error = (message) => {
      compact(false)
      find('#checkProblem').textContent = message
      review.open = true
    }
    try {
      const view = measured(build(), draft.readings, draft.scans)
      if (selected().prediction && Boolean(view.replay.speed) !== Boolean(profile.speed))
        throw Error(
          'Speed pool differs from the search. Check the first reading or update My Game.',
        )
      compact(true)
      const prediction = selected().prediction
      const show = (rates) => {
        out.className = ''
        out.innerHTML = report(view, rates, prediction)
        if (!view.payload) {
          area.textContent = 'For sharing, use at least 1,000 banked seconds.'
          return
        }
        view.payload.windows[0].forecast = {
          source: prediction ? 'search' : 'replay',
          version: toolkitVersion,
          n: prediction ? prediction.n : digs,
          rates,
        }
        shareSample(area, view.payload, {
          quick: true,
          onBusy(busy) {
            controls.disabled = reset.disabled = busy
          },
          onReceived() {
            sent = true
            reset.disabled = false
            if (memory === draft) store(null)
            comparisonLabel(profile)
          },
        })
      }
      if (prediction) return show(prediction.rates)
      out.className = ''
      out.textContent = 'Simulating your saved build…'
      const task = (worker = new Worker(new URL('./replay.js', import.meta.url), {
        type: 'module',
      }))
      task.onmessage = ({ data }) => {
        if (task !== worker || !alive()) return
        stop()
        if (data.rates) show(data.rates)
        else error('Unable to replay this build. Check your readings or run a search.')
      }
      task.onerror = () => {
        if (task !== worker) return
        stop()
        error('Replay unavailable. Run a search and try again.')
      }
      task.postMessage({ task: 'rates', profile: view.replay })
    } catch (e) {
      error(e.message)
    }
  }
  const tiles = [...root.querySelectorAll('.shot-tile')]
  function paint(side) {
    const tile = tiles[stages.indexOf(side)]
    const r = draft.readings[side]
    tile.classList.toggle('read', !!r)
    tile.querySelector('.choose-shot').innerHTML =
      icon(r ? 'check' : 'upload') + (r ? 'Replace' : 'Upload')
    tile.querySelector('small').textContent = r ? (r.bank ? r.bank + ' s' : 'Check bank') : ''
  }
  function fill(side) {
    for (const input of inputs) {
      if (input.dataset.side === side)
        input.value = draft.readings[side]?.[input.dataset.counter] ?? ''
    }
    paint(side)
  }
  stages.forEach((side, i) => {
    const tile = tiles[i],
      pick = tile.querySelector('.choose-shot'),
      file = tile.querySelector('input')
    const status = tile.querySelector('small')
    async function read(files) {
      if (!files?.length || jobs.has(side) || controls.disabled || !alive()) return
      jobs.add(side)
      pick.disabled = true
      status.textContent = 'Reading…'
      refresh()
      try {
        const { values, context } = captureFrom(await pixels(files[0]))
        if (!alive()) return
        if (!context && !values.bank) throw Error('Use a full Digsite screenshot.')
        expanded = false
        draft.scans[side] = values
        draft.readings[side] = { ...values, ...context }
        fill(side)
        if (!values.bank) review.open = true
      } catch (e) {
        status.textContent = draft.readings[side]
          ? 'Couldn’t read. Previous shot kept.'
          : 'Try a full Digsite shot.'
      } finally {
        jobs.delete(side)
        pick.disabled = false
        if (alive()) refresh()
      }
    }
    pick.onclick = () => file.click()
    file.onchange = () => {
      read([...file.files])
      file.value = ''
    }
    imageTarget(pick, heading(side), read)
    fill(side)
  })
  review.oninput = ({ target }) => {
    const { side, counter } = target.dataset
    draft.readings[side][counter] = target.value.trim()
    paint(side)
    refresh()
  }
  reset.onclick = () => {
    store(null)
    draft = fresh()
    controls.disabled = false
    sent = false
    expanded = false
    review.open = false
    stages.forEach(fill)
    showChoice()
    refresh()
  }
  showChoice()
  refresh()
}
