import { forecast, measured, differences } from './field-check.js'
import { labels, contextLabels, stages, imported, isLevelUp } from './pilot-data.js'
import { captureFrom, pixels, families } from './pilot-read.js'
import { compareGains } from './run-range.js'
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
  const message = draft
    ? draft.readings.before && draft.readings.after
      ? 'Review your comparison'
      : draft.readings.before
        ? 'Add your after screenshot'
        : 'Add your before screenshot'
    : 'Before and after screenshots'
  for (const label of document.querySelectorAll('#compareDig small, #checkBuild small'))
    label.textContent = message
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
    <small role="status"></small><small class="image-size"></small><button type="button" class="adjust" hidden>Adjust crop</button>
  </div>`
}

function readingTable() {
  return `<table aria-label="Screenshot readings"><thead><tr><th>Digsite</th><th>Before</th><th>After</th></tr></thead>
    <tbody>${Object.entries(fields)
      .map(
        ([k, name]) =>
          `<tr><th scope="row">${name}${k === 'speedPool' ? ' ' + helpButton('speed') : ''}</th>${stages
            .map(
              (side) =>
                `<td><input type="text" maxlength="22" autocomplete="off" spellcheck="false" placeholder="—"
          data-side="${side}" data-counter="${k}" aria-label="${heading(side)} ${name}"></td>`,
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`
}

function report(view, rates, prediction, bands) {
  const { entry, warnings } = view
  const rows = compareGains(differences(entry, rates), entry, view.replay.asc, bands)
  const bank = entry.rows.bank
  const approx = rows.some((r) => r.approximate)
  const label = (key) => (key === 'fragments' ? 'Fragments' : labels[key])
  const table = (
    items,
    name,
  ) => `<table aria-label="${name}"><thead><tr><th>Gain</th><th>Sim</th><th>Actual</th><th>Error</th></tr></thead>
    <tbody>${items
      .map(
        ({ key, actual, predicted, approximate, error, band, status }) =>
          `<tr class="gain"><th scope="row">${label(key)}</th><td>${amount(predicted)}</td><td><b>${approximate ? '≈' : ''}${amount(actual)}</b></td><td>${percent(error)}</td></tr>
      ${band ? `<tr class="range-note"><td colspan="4"><span class="range-${status}">${status}${status === 'Unclear' ? ' · rounded' : ' range'}</span> ${amount(band[0])} – ${amount(band[1])}</td></tr>` : ''}`,
      )
      .join('')}</tbody></table>`
  const top = rows.filter((r) => ['xp', 'fragments'].includes(r.key))
  const other = rows.filter((r) => !top.includes(r))
  const all = top.some((r) => r.key === 'fragments')
  return `<div class="head"><h3>${bank.abbreviated ? '≈ ' : ''}${bank.delta.toLocaleString('en-US')} banked seconds</h3>
    <small>${prediction ? 'Search · ' + Number(prediction.n).toLocaleString('en-US') : 'Replay · ' + digs} digs</small></div>
    ${table(all ? top : rows, 'Predicted and actual gains')}
    <small>${bands ? 'Ranges show the middle 85% of simulated gains. ' : ''}+ means the sim ran high, − means low. ${approx ? '≈ marks estimates.' : ''} ${rows.some((r) => r.error == null) ? 'No percentage for zero gain.' : ''}</small>
    ${all ? `<details><summary>Fragments by rarity</summary>${table(other, 'Fragment gains')}</details>` : other.length ? '<p>Total unavailable. Check the missing or rounded fragment balances.</p>' : ''}
    ${bands ? `<details class="explain-range"><summary>What’s the 85% range?</summary><p>We rolled the rewards on 256 digs, then sampled 400 stretches of play for your bank spend. The range shows the middle 85% of gains we’d expect for each row. ${prediction ? 'The sim column keeps your search estimate.' : 'The sim column uses a replay of your saved build.'}</p><p>Above or below describes your actual gain. Rounded bank readings widen the range. If rounding the bank or gain could change the answer, you’ll see “Unclear”. One unusual run can happen even with an accurate model.</p></details>` : '<p>Estimated range unavailable for this window. Try a 20K bank spend.</p>'}
    ${warnings
      .filter((w) => !w.startsWith('Banked seconds are abbreviated'))
      .map((w) => '<p>' + w + '</p>')
      .join('')}`
}

export function openComparison({ profile, result, displayed, applied, modal }) {
  const title = 'Compare with a run'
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
    selected: Number(choices.length === 2 && displayed === result.pick),
    readings: {},
    scans: {},
  })
  const previous = restore(profile)
  // If a search replaced an empty comparison, follow the new forecast.
  // Never replace a partly captured pair without the player's choice.
  const hasShots = stages.some((s) => previous?.readings[s])
  let draft = current && !hasShots ? fresh() : (previous ?? fresh())
  const different = previous && result && JSON.stringify(choices) !== JSON.stringify(draft.choices)
  modal(
    title,
    `<div id="digCheck">
    <p class="check-intro">See your XP and fragment gains against the sim. Screenshots stay on this device.</p>
    <p id="oldCheck" hidden>Showing a saved comparison. Start over to use the latest search.</p>
    <fieldset>
      <div class="head"><strong>Build used in game</strong><small>Lv ${profile.level}</small></div>
      <div class="tabs" role="group" aria-label="Build used in game"></div>
      <div class="check-split"></div>
      <button id="changeShots" type="button" hidden><span></span>Change shots</button>
      <div class="check-intro">
        <ol class="check-steps"><li>Screenshot the Digsite with XP, fragments and banked seconds visible.</li>
        <li>Spend about 20K banked seconds in rabbit mode with Auto on. Keep the same build. Avoid taps and purchases.</li>
        <li>Pause fast-forward and take the same shot again.</li></ol>
        <details class="sample-shots"><summary>See example screenshots</summary>
          ${stages.map((s) => `<button type="button" data-guide="${s}"><img loading="lazy" alt="Digsite ${s}" src="./guide-${s}.webp">${heading(s)} ↗</button>`).join('')}
        </details>
      </div>
      <div class="check-shots">${stages.map(tile).join('')}</div>
      <p id="nextShot" class="check-tip"></p>
      <button type="button" id="typeShots">Enter counters manually</button>
      <div id="levelQuestion" hidden><label>Spent points or changed your build during the burn?
        <select id="burnBuild"><option value="">Choose…</option><option value="unchanged">No, same build</option><option value="changed">Yes, build changed</option></select>
      </label></div>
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
  find('#oldCheck').hidden = !different
  const area = find('#submitArea'),
    out = find('#checkResults'),
    review = find('#readCheck')
  const reset = find('#resetCheck'),
    controls = find('fieldset'),
    tabs = find('.tabs')
  let worker,
    pending,
    sent = false,
    expanded = false
  const jobs = new Set()
  const alive = () => root.isConnected && dialog.open
  const stop = () => {
    clearTimeout(pending)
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
  const burnBuild = find('#burnBuild')
  burnBuild.onchange = () => refresh()
  function refresh(typing = false) {
    stop()
    area.replaceChildren()
    out.replaceChildren()
    find('#checkProblem').textContent = ''
    const full = stages.every((s) => draft.readings[s])
    const up = full && isLevelUp(draft.readings)
    find('#levelQuestion').hidden = !up
    if (!up) burnBuild.value = ''
    const started = stages.some((s) => draft.readings[s])
    reset.hidden = !started
    reset.disabled = jobs.size > 0
    find('#typeShots').disabled = jobs.size > 0
    review.hidden = !started
    if (!sent && (started || selected().prediction)) store(draft)
    comparisonLabel(profile)
    for (const input of inputs)
      input.disabled = !draft.readings[input.dataset.side] || jobs.has(input.dataset.side)
    find('#typeShots').hidden = full
    find('#nextShot').textContent =
      started && !full
        ? 'Saved in this tab. Reopen here to add the ' +
          (draft.readings.before ? 'after' : 'before') +
          ' shot.'
        : !started
          ? 'Phone screenshot or emulator window · PNG, JPG or WebP'
          : ''
    if (!full || jobs.size || sent) return compact(false)
    const error = (message) => {
      compact(false)
      find('#checkProblem').textContent = message
      review.open = true
    }
    try {
      if (up && !burnBuild.value) return compact(false)
      const readings = up ? { ...draft.readings, levelUp: burnBuild.value } : draft.readings
      const view = measured(build(), readings, draft.scans)
      if (view.replay && selected().prediction && Boolean(view.replay.speed) !== Boolean(profile.speed))
        throw Error(
          'Speed Mod Pool differs from the search. Check the first reading or update My Game.',
        )
      compact(true)
      const prediction = selected().prediction
      const show = (rates, bands) => {
        out.className = ''
        if (view.replay) out.innerHTML = report(view, rates, prediction, bands)
        else {
          const gains = Object.entries(view.entry.rows)
            .filter(([key, row]) => key !== 'bank' && row.delta != null)
            .map(([key, row]) => labels[key] + ' +' + (row.rateApproximate ? '≈' : '') + amount(row.delta))
          out.textContent = [view.entry.rows.bank.delta.toLocaleString('en-US') + ' s', ...gains,
            'Build changed. Excluded from sim comparisons.', ...view.warnings].join(' · ')
        }
        if (!review.open && !expanded) dialog.scrollTop = 0
        if (!view.payload) {
          area.textContent = 'For sharing, use at least 1,000 banked seconds.'
          return
        }
        if (view.replay) view.payload.windows[0].forecast = {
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
      out.className = ''
      if (!view.replay) return show()
      out.textContent = 'Checking your results against the sim…'
      const calculate = () => {
        if (!alive()) return
        const task = (worker = new Worker(new URL('./replay.js', import.meta.url), {
          type: 'module',
        }))
        task.onmessage = ({ data }) => {
          if (task !== worker || !alive()) return
          stop()
          if (data.rates) show(data.rates, data.bands)
          else if (prediction) show(prediction.rates)
          else error('Unable to replay this build. Check your readings or run a search.')
        }
        task.onerror = () => {
          if (task !== worker) return
          stop()
          if (prediction) return show(prediction.rates)
          error('Replay unavailable. Run a search and try again.')
        }
        task.postMessage({
          task: 'comparison',
          profile: view.replay,
          bank: view.entry.rows.bank,
          rates: prediction?.rates,
        })
      }
      if (typing) pending = setTimeout(calculate, 300)
      else calculate()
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
    const adjust = tile.querySelector('.adjust')
    const imageSize = tile.querySelector('.image-size')
    let source
    adjust.onclick = () => read([source], true)
    tile.forget = () => {
      source = null
      adjust.hidden = true
      imageSize.textContent = ''
    }
    async function read(files, manual = false) {
      if (!files?.length || jobs.has(side) || controls.disabled || !alive()) return
      jobs.add(side)
      pick.disabled = adjust.disabled = true
      status.textContent = 'Reading…'
      refresh()
      try {
        source = files[0]
        adjust.hidden = false
        imageSize.textContent = ''
        const { values, context, uncertain } = captureFrom(
          await pixels(source, {
            adjust: manual,
            digsite: true,
            info({ width, height, frame, mode }) {
              imageSize.textContent =
                width +
                ' × ' +
                height +
                (mode === 'Portrait' ? ' px' : ' · ' + mode + ' ' + frame.width + ' px wide')
            },
          }),
        )
        if (!alive()) return
        if (!context && !values.bank && !families.some((k) => values[k]))
          throw Error('Use a full Digsite screenshot.')
        expanded = false
        draft.scans[side] = values
        burnBuild.value = ''
        draft.readings[side] = { ...values, ...context }
        fill(side)
        const missing = ['bank', 'xp', 'level', ...families.slice(0, profile.asc ? 6 : 5)].filter(
          (k) => !draft.readings[side][k],
        )
        if (missing.length) {
          review.open = true
          status.textContent = 'Check ' + missing.map((k) => fields[k]).join(', ')
        } else if (uncertain?.length) review.open = true
      } catch (e) {
        expanded = true
        status.textContent =
          (e.message === 'Crop cancelled.'
            ? 'Crop cancelled.'
            : source.size > 12e6
              ? 'Limit 12 MB.'
              : 'Try adjusting the crop.') +
          (draft.readings[side] ? ' Previous readings kept.' : '')
      } finally {
        jobs.delete(side)
        pick.disabled = adjust.disabled = false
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
  find('#typeShots').onclick = () => {
    for (const side of stages) draft.readings[side] ??= {}
    expanded = true
    review.open = true
    refresh()
    inputs.find((el) => !el.value)?.focus()
  }
  review.oninput = ({ target }) => {
    const { side, counter } = target.dataset
    if (counter === 'level') burnBuild.value = ''
    draft.readings[side][counter] = target.value.trim()
    paint(side)
    refresh(true)
  }
  reset.onclick = () => {
    store(null)
    draft = fresh()
    find('#oldCheck').hidden = true
    for (const tile of tiles) tile.forget()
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
