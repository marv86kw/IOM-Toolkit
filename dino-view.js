import { firstDinoStage, idolSlots, idols, idolCap, rankXP, project, hours } from './dino.js'
import { caps, upCap } from './player.js'
import { validate, blank, parseSave } from './profile.js'
import { blockIDs, upgrades, ores } from './tables.js'

const fmt = (n, d = 0) =>
  n == null
    ? '—'
    : Number.isFinite(n)
      ? n.toLocaleString('en-US', { maximumFractionDigits: d })
      : 'No yield'
const short = (n) =>
  n == null
    ? '—'
    : Number.isFinite(n)
      ? n.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
      : 'No yield'
function time(h) {
  if (h == null) return 'Enter income'
  if (!Number.isFinite(h)) return 'No yield'
  if (h === 0) return 'Done'
  const mins = Math.ceil(h * 60)
  if (mins < 60) return mins + 'm'
  if (mins < 1440) return Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm'
  return Math.floor(mins / 1440) + 'd ' + (Math.floor(mins / 60) % 24) + 'h'
}
const input = (key, title, v, max = 9999999, min = 0, required = true, step = 1) =>
  `<label>${title}<input name="${key}" type="number" inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${min}" max="${max}" step="${step}" value="${v ?? ''}" ${required ? 'required' : ''}></label>`
const select = (key, title, values, v) =>
  `<label>${title}<select name="${key}">${values.map(([k, t]) => `<option value="${k}" ${v == k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
// The two searches can select the same stats. Keep the original row indices
// for selection, including when either search finds the player's own split.
const builds = ['current', 'pick', 'depth']
export function dinoRows(result) {
  const groups = new Map()
  const noXP = !result.only && !result.pick.rate && !result.current.rate
  for (const [i, k] of builds.entries()) {
    if ((result.only && i > 0) || (noXP && i === 1)) continue
    const split = result[k].stats.join(',')
    if (!groups.has(split)) groups.set(split, { i, k, labels: [] })
    groups.get(split).labels.push(['Your split', 'Dino XP', 'Stage clears'][i])
  }
  return [...groups.values()].map(({ i, k, labels }) => ({ i, k, label: labels.join(' + ') }))
}

// A synthetic pre-Ascension build for the Dino example. It never replaces My Game.
export function exampleDino() {
  const p = blank()
  Object.assign(p, {
    source: 'Dino example',
    level: 94,
    record: 121,
    asc: 0,
    stats: [45, 19, 0, 0, 30, 0, 0],
    speed: 500000,
    fragments: [30400, 16700, 3800, 12000, 2500, 0],
  })
  Object.assign(p.ext, { dino: 8, bonker: 1, avada: 1, ability: 3, obelisk: 65, axolotl: 10 })
  for (const k of Object.keys(upgrades)) if (upCap(p, k)) p.up[k] = upCap(p, k)
  for (const k of blockIDs.slice(0, 21)) if (!k.startsWith('div')) p.cards[k] = 3
  p.idols = idols.slice(0, 24).map((_, i) => idolCap(i, 8))
  p.idols.splice(19, 5, 819, 630, 720, 700, 648)
  return validate(p)
}
function inventory(p) {
  const groups = ores.slice(1, p.asc ? 7 : 6)
  return groups
    .map((rarity, j) => {
      const fields = idolSlots(p.asc)
        .map((i) => {
          const [name, k] = idols[i]
          if (k !== j + 1) return ''
          const value = p.idols?.[i] ?? (i === 24 ? p.ext.hestia : i === 34 ? p.ext.hades : null)
          return input(
            'idol' + i,
            name +
              ` <small data-cap="${i}"></small>` +
              (i >= 24 ? ` <small class="dn-check-level" data-verify="${i}">Verify</small>` : ''),
            value,
            1000000,
            0,
            false,
          )
        })
        .join('')
      return `<details class="dn-group"><summary>${rarity}<span data-group="${j}"></span></summary><div class="dn-fields">${fields}</div></details>`
    })
    .join('')
}

export const dinoWorker = () => new Worker('./dino-worker.js', { type: 'module' })
// Keep a plan in memory when switching goals. Changing My Game creates a new profile.
const drafts = new WeakMap()
const panels = new WeakMap()
export function dinoView(root, p, result, { bars, icon, apply, copy }) {
  if (panels.has(result)) {
    root.replaceChildren(panels.get(result))
    return
  }
  const rank = Math.max(0, p.ext.dino || 0)
  const slots = idolSlots(p.asc)
  const amounts = ores.slice(1, p.asc ? 7 : 6)
  const rows = dinoRows(result)
  const winner = result.only
    ? result.current
    : result.comparison.better
      ? result.pick
      : rows.reduce((a, row) => (a.rate < result[row.k].rate ? result[row.k] : a), result.current)
  const noXP = !rows.some(({ k }) => result[k].rate > 0)
  const initial = noXP && !result.only ? result.depth : winner
  let selected = rows.find(({ k }) => String(result[k].stats) === String(initial.stats))?.i ?? 0
  root.innerHTML = `<form class="dn">
    <div class="dn-head"><h2>Dino Quest</h2><button type="button" class="quiet" id="copy">${icon('copy')}Copy</button></div>
    <section id="dn-results"></section>
    <details class="dn-plan"><summary>Quest progress <span id="dn-left"></span></summary>
    <div class="dn-fields">
      ${select('rank', 'Current rank', [[0, 'Select rank'], ...Array.from({ length: 11 }, (_, i) => [i + 1, String(i + 1)])], rank ?? 0)}
      ${input('xp', 'Current XP', 0, 10000000)}
      ${input('income', 'Income / hour', '', 1e12, 0, false, 'any')}
      ${select(
        'basis',
        'Income unit',
        [
          ['ticks', 'Attack ticks'],
          ['seconds', 'Banked seconds'],
        ],
        'ticks',
      )}
      ${select(
        'goal',
        'Target rank',
        [
          [0, 'Current rank'],
          [9, 'Rank 9'],
          [10, 'Rank 10'],
          [11, 'Rank 11'],
        ],
        rank === 11 ? 11 : 10,
      )}
    </div>
    <label class="dn-check"><input type="checkbox" name="t2" ${rank === 11 ? 'checked' : ''}> Rank 11 · D10 T2</label>
    <details><summary>Bonuses &amp; caps</summary>
    <div class="dn-fields">
    ${input('reduction', 'XP discount (%)', 0, 99, 0, true, 'any')}
    ${input('next', 'Next rank XP (exact)', '', 1e7, 1, false)}
    ${input('extra', 'Extra Aphrodite cap', 0, 1000)}
    </div>
    <button type="button" class="outlined" data-buns>Polychrome Buns −4%</button>
    <p class="dn-hint" id="dn-cost" aria-live="polite"></p>
    </details>
    <section id="dn-details" aria-live="polite"></section>
    <details class="dn-budget"><summary>Idol budget <span id="dn-budget-count"></span></summary>
    <h3>Fragments owned</h3>
    <div class="dn-fields dn-stats">${amounts.map((name, i) => input('bal' + i, name, p.fragments?.[i] ?? 0, 1e15, 0, true, 'any')).join('')}</div>
    <div class="dn-head"><h3>Idol levels</h3></div>
    <details class="dn-import"><summary>Import levels &amp; rank</summary>
      <textarea aria-label="Game export for idols" rows="3" placeholder="Paste game JSON"></textarea>
      <button type="button" data-load>Import</button><span role="status" id="dn-load"></span>
    </details>
    <div class="dn-head dn-levels"><small id="dn-source"></small><button type="button" data-missing hidden></button></div>
    ${inventory(p)}
    <div id="dn-farm"></div>
    </details>
    <div class="dn-save"><button class="outlined" type="button" data-save-dino>Save plan</button><span id="dn-save-note" role="status"></span></div>
    </details>
    </form>`
  const form = root.querySelector('form')
  const find = (s) => form.querySelector(s)
  const field = (k) => form.elements.namedItem(k)
  const val = (k) => (field(k).value === '' ? null : field(k).valueAsNumber)
  const pick = (k) => Number(field(k).value)
  const view = find('#dn-results')
  const details = find('#dn-details')
  const farm = find('#dn-farm')
  panels.set(result, form)
  form.onsubmit = (e) => e.preventDefault()
  function state() {
    const rank = pick('rank')
    const target = Math.max(rank, pick('goal'))
    return {
      rank,
      goal: target,
      asc: p.asc,
      xp: val('xp'),
      income: val('income'),
      basis: field('basis').value,
      reduction: val('reduction'),
      next: val('next'),
      extra: val('extra'),
      owned: idols.map((_, i) => (slots.includes(i) ? val('idol' + i) : 0)),
      balances: amounts.map((_, i) => val('bal' + i)),
    }
  }
  function refresh() {
    const unlocked = field('t2')
    if (pick('rank') === 11) unlocked.checked = true
    unlocked.disabled = pick('rank') === 11
    field('goal').querySelector('[value="11"]').disabled = !unlocked.checked
    if (!unlocked.checked && pick('goal') === 11) field('goal').value = '10'
    for (const k of [9, 10])
      field('goal').querySelector('[value="' + k + '"]').disabled = pick('rank') > k
    if (pick('goal') && pick('goal') < pick('rank')) field('goal').value = '0'
    const s = state()
    const capped = s.rank === (unlocked.checked ? 11 : 10)
    field('next').disabled = field('xp').disabled = !s.rank || capped
    field('next').placeholder =
      capped || !s.rank ? '—' : String(Math.round(rankXP[s.rank + 1] * (1 - s.reduction / 100)))
    find('#dn-cost').textContent =
      capped || !s.rank || !field('reduction').validity.valid
        ? ''
        : 'Rank ' +
          (s.rank + 1) +
          ' · ' +
          fmt(s.next || +field('next').placeholder) +
          ' XP · ' +
          fmt(Math.max(0, (s.next || +field('next').placeholder) - s.xp)) +
          ' left'
    const missing = slots.filter((i) => s.owned[i] === null)
    const missingBtn = find('[data-missing]')
    missingBtn.hidden = !missing.length
    missingBtn.textContent = missing.length + ' missing'
    missingBtn.onclick = () => {
      const el = field('idol' + missing[0])
      el.closest('details').open = true
      el.focus()
    }
    find('#dn-source').textContent = s.rank ? 'Owned / rank ' + s.goal + ' cap' : 'Owned'
    for (const el of form.querySelectorAll('[data-verify]')) {
      const k = 'idol' + el.dataset.verify
      el.hidden = !field(k).value || edited.has(k)
    }
    find('#dn-budget-count').textContent = missing.length ? missing.length + ' missing' : ''
    for (const el of form.querySelectorAll('[data-cap]'))
      el.textContent = s.rank ? ' / ' + fmt(idolCap(+el.dataset.cap, s.goal, s.extra)) : ''
    for (const group of form.querySelectorAll('[data-group]')) {
      const j = +group.dataset.group
      const levels = slots.filter((i) => idols[i][1] === j + 1)
      const missing = levels.filter((i) => s.owned[i] === null).length
      const left = levels.reduce(
        (a, i) => a + Math.max(0, idolCap(i, s.goal, s.extra) - s.owned[i]),
        0,
      )
      group.textContent = missing ? missing + ' missing' : s.rank ? fmt(left) + ' left' : ''
    }
    showPlan(s)
  }
  const selection = () => rows.find((row) => row.i === selected)
  const selectedBuild = () => result[selection().k]
  function draw() {
    const b = selectedBuild()
    const vs = result.comparison
    const changed = String(b.stats) !== String(result.current.stats)
    const metric = (name, value) => `<div><small>${name}</small><strong>${value}</strong></div>`
    const title = noXP
      ? 'No stage 110 clears'
      : result.only
        ? 'Current build'
        : !changed
          ? 'Current build'
          : selection().k === 'depth' && String(b.stats) !== String(result.pick.stats)
            ? 'Most clears'
            : vs.better
              ? 'Recommended build'
              : 'Candidate build'
    const xpDelta = b.rate - result.current.rate
    const label = noXP ? 'Best clear' : 'Dino XP / 1k ticks'
    const value = noXP ? 'S' + b.peak : fmt(b.rate, 3)
    view.innerHTML = `<div class="dn-rate"><div><small>${label}</small><strong>${value}</strong></div>
    ${changed && !noXP ? `<span class="${xpDelta > 0 ? 'good' : 'sub'}">${xpDelta > 0 ? '+' : ''}${fmt(xpDelta, 3)} vs current</span>` : ''}</div>
    <div class="dn-head"><h3>${title}</h3><small>${fmt(result.n)} digs</small></div>
    ${bars(b.stats, changed)}
    ${changed ? '<button id="use" type="button" class="outlined full">Use this build</button>' : ''}
    <div class="dn-grid">${metric('Clears / dig', fmt(b.avg, 1))}${metric('Ticks / dig', fmt(b.ticks))}${metric('S110 clears', fmt(b.hit * 100, 1) + '%')}</div>
    ${
      rows.length > 1
        ? `<div class="dn-compare"><div><span>Build</span><span>XP / 1k</span><span>Clears</span><span>Ticks</span></div>
      ${rows.map(({ i, k, label }) => `<button type="button" data-row="${i}" aria-pressed="${selected === i}"><b>${label}</b><span>${fmt(result[k].rate, 3)}</span><span>${fmt(result[k].avg, 1)}</span><span>${fmt(result[k].ticks)}</span></button>`).join('')}</div>`
        : ''
    }
    <details><summary>Run details</summary><dl class="dn-data">
    <dt>Highest clear</dt><dd>S${b.peak}</dd>
    <dt>Seconds / 1k ticks</dt><dd>${fmt(b.secondsPerTick * 1000)}</dd>
    <dt>Fragments / 1k ticks</dt><dd>${fmt(
      b.frags.reduce((n, v) => n + v, 0),
      1,
    )}</dd>
    ${vs && !noXP ? `<dt>Dino vs current · 95% margin</dt><dd>${fmt(vs.delta, 3)} ± ${fmt(vs.margin, 3)}</dd>` : ''}
    <dt>Builds tested</dt><dd>${fmt(result.tested)}</dd>
    <dt>Seed</dt><dd>${result.seed}</dd></dl></details>`
    if (changed) find('#use').onclick = () => apply(b.stats)
    find('#copy').onclick = () => copy(b)
  }
  function showPlan(s) {
    const r = result
    const b = selectedBuild()
    const timeFor = (t) => time(hours(t, s.income, s.basis, b))
    find('#dn-left').textContent = s.rank ? 'Rank ' + s.rank : ''
    farm.replaceChildren()
    let detail = ''
    try {
      if (!s.rank) detail = ''
      else if (['xp', 'reduction', 'income', 'next'].some((k) => !field(k).validity.valid))
        detail = '<p class="dn-warn">Check quest values</p>'
      else {
        const budgetValid = [...form.querySelectorAll('.dn-budget input, [name=extra]')].every(
          (el) => el.validity.valid,
        )
        if (!budgetValid) {
          s.owned = s.owned.map(() => null)
          s.balances = s.balances.map(() => 0)
          s.extra = 0
        }
        const totals = project(s, b, s.goal)
        find('#dn-left').textContent = 'Rank ' + s.goal + ' · ' + fmt(totals.xp) + ' XP left'
        const rankByTime = (x) => (s.basis === 'seconds' && s.income ? x.secondsPerTick : 1)
        let race = ''
        if (rows.length > 1 && totals.both !== null && totals.both !== 0) {
          const candidates = rows
            .map(({ k, label }) => {
              const plan = project(s, r[k], s.goal)
              return { k, label, plan, clock: plan.both * rankByTime(r[k]) }
            })
            .sort((a, b) => a.clock - b.clock)
          const leader = candidates[0]
          const finishLabel = (n) =>
            s.income
              ? time(hours(n.plan.both, s.income, s.basis, r[n.k]))
              : short(n.plan.both) + ' ticks'
          if (Number.isFinite(leader.clock)) {
            race = `<div class="dn-race"><b>Rank ${s.goal} + idols</b>${candidates.map((c) => `<div><span>${c.label}</span><strong>${finishLabel(c)}</strong></div>`).join('')}
</div>`
          }
        }
        const deadline = (name, t, note) =>
          `<div class="dn-deadline"><div><b>${name}</b><small>${note}</small></div><div><strong>${t === 0 ? 'Done' : t === null ? 'Pending' : !isFinite(t) ? 'No yield' : s.income ? timeFor(t) : short(t) + ' ticks'}</strong><small>${t > 0 && isFinite(t) && s.income ? fmt(t) + ' ticks' : ''}</small></div></div>`
        detail = `<h3>${s.income ? 'Time left' : 'Ticks left'}</h3>
          ${[9, 10, ...(field('t2').checked ? [11] : [])]
            .map((n) => {
              const a = project(s, b, n)
              return deadline('Dino ' + n, a.quest, a.xp ? fmt(a.xp) + ' XP left' : 'Rank reached')
            })
            .join('')}
          `
        farm.innerHTML = !budgetValid
          ? '<p class="dn-warn">Check balances and caps</p>'
          : `
          ${deadline('Idol fragments · rank ' + s.goal, totals.farm, totals.farm === null ? 'Missing levels' : '')}
          ${deadline('All idols + Dino ' + s.goal, totals.both, totals.limiting && totals.both ? 'Limited by ' + totals.limiting : '')}
          ${race}
          <h3>Idol budget · rank ${s.goal}</h3>
          <table><thead><tr><th>Type</th><th>Per 1k<br>ticks</th><th>Needed</th><th>Ticks</th></tr></thead><tbody>
          ${totals.rows.map((x) => `<tr class="${x.name === totals.limiting ? 'dn-slow' : ''}"><td>${x.name}</td><td>${fmt(x.rate, 1)}</td><td>${x.missing ? x.missing + ' missing' : short(x.need)}</td><td>${short(x.ticks)}</td></tr>`).join('')}</tbody></table>
          <p class="dn-hint">Up to 999 / level</p>`
      }
    } catch (e) {
      detail = `<p class="dn-warn">${e.message}</p>`
    }
    details.innerHTML = detail
  }
  const edited = new Set()

  form.oninput = (e) => {
    edited.add(e.target.name)
    if (e.target.matches('textarea')) {
      find('#dn-load').textContent = ''
      return
    }

    if (e.target.name === 't2' && field('t2').checked) field('goal').value = 11
    if (e.target.name === 'rank') {
      field('xp').value = 0
      field('next').value = ''
    }
    refresh()
  }
  form.onclick = (e) => {
    const btn = e.target.closest('[data-row]')
    if (btn) {
      selected = Number(btn.dataset.row)
      draw()
      refresh()
      find('[data-row="' + selected + '"]').focus({ preventScroll: true })
    }
  }
  find('[data-buns]').onclick = () => {
    field('reduction').value = '4'
    field('reduction').dispatchEvent(new Event('input', { bubbles: true }))
  }
  find('[data-load]').onclick = () => {
    const note = find('#dn-load'),
      paste = find('textarea')
    try {
      const input = parseSave(paste.value)
      if (!input.idols?.length) throw Error()
      for (const i of slots) {
        field('idol' + i).value = input.idols[i] ?? ''
        edited.delete('idol' + i)
      }
      const rank = Math.max(0, input.ext.dino)
      if ((input.from?.includes('dino') || input.ext.dino > 0) && rank !== pick('rank')) {
        field('rank').value = rank
        field('xp').value = 0
        field('next').value = ''
        field('t2').checked = input.ext.dino === 11 || field('t2').checked
        field('goal').value = field('t2').checked ? 11 : 10
      }
      note.textContent = 'Imported'
      paste.value = ''
      refresh()
    } catch {
      note.textContent = 'Invalid export or missing idol levels.'
    }
  }
  form.addEventListener(
    'invalid',
    (e) => {
      for (let d = e.target.closest('details'); d; d = d.parentElement.closest('details'))
        d.open = true
    },
    true,
  )
  draw()
  {
    const key = 'iom-tools:dino:v2'
    const anchor = JSON.stringify([
      p.asc,
      p.level,
      p.record,
      p.idols,
      p.fragments,
      p.ext.dino,
      p.ext.hestia,
      p.ext.hades,
      p.stats,
    ])
    const note = find('#dn-save-note')
    const inputs = Array.from(form.querySelectorAll('input[name],select[name]'))
    const values = () => inputs.map((el) => (el.type === 'checkbox' ? el.checked : el.value))
    const defaults = values()
    function restore(row) {
      inputs.forEach((el, i) => {
        if (el.type === 'checkbox') el.checked = row[i] === true
        else el.value = row[i]
      })
    }
    let last
    function status() {
      note.textContent = last === JSON.stringify(values()) ? 'Saved' : ''
    }
    try {
      let saved = JSON.parse(localStorage.getItem(key))
      if (saved?.anchor !== anchor) {
        const old = JSON.parse(localStorage.getItem('iom-tools:dino:v1'))
        if (old?.anchor === anchor && Array.isArray(old.fields)) {
          const fields = old.fields.slice(caps(p).filter(Boolean).length + 1)
          if (fields.length === inputs.length + 1 && ['110', '111'].includes(fields[5]))
            fields.splice(5, 1)
          saved = { anchor, fields }
        }
      }
      if (
        saved?.anchor === anchor &&
        Array.isArray(saved.fields) &&
        saved.fields.length === inputs.length
      ) {
        restore(saved.fields)
        if (
          JSON.stringify(values()) === JSON.stringify(saved.fields) &&
          inputs.every((el) => el.validity.valid)
        ) {
          last = JSON.stringify(values())
        } else restore(defaults)
      }
    } catch {
      restore(defaults)
    }
    find('[data-save-dino]').onclick = () => {
      if (!form.reportValidity()) return
      try {
        localStorage.setItem(key, JSON.stringify({ anchor, fields: values() }))
        last = JSON.stringify(values())
        status()
      } catch {
        note.textContent = 'Save failed. Check browser storage.'
      }
    }
    if (drafts.has(p)) {
      const draft = drafts.get(p)
      restore(draft.fields)
      for (const name of draft.edited) edited.add(name)
    }
    const cache = () => {
      drafts.set(p, { fields: values(), edited: [...edited] })
      status()
    }
    form.addEventListener('input', cache)
    find('[data-load]').addEventListener('click', cache)
    status()
  }
  refresh()
}
