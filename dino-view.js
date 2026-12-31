import { firstDinoStage, idolSlots, idols, idolCap, rankXP, project, hours } from './dino.js'
import { budget, caps, upCap } from './player.js'
import { validate, blank, parseSave } from './profile.js'
import { blockIDs, upgrades, names, ores } from './tables.js'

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
const rowNames = ['Your split', 'Dino search', 'Stage search']
const builds = ['current', 'pick', 'depth']
const abbrev = ['STR', 'AGI', 'PER', 'INT', 'LCK', 'DIV', 'COR']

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
            name + ` <small data-cap="${i}"></small>`,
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

export function dinoView(
  root,
  profile,
  makeWorker = () => new Worker('./dino-worker.js', { type: 'module' }),
) {
  const p = profile.source === 'Example' ? exampleDino() : structuredClone(profile)
  const demo = p.source === 'Dino example'
  const rank = p.ext.dino > 0 ? p.ext.dino : null
  const limits = caps(p)
  const slots = idolSlots(p.asc)
  const stages = p.asc ? 6 : 5
  const amounts = ores.slice(1, stages + 1)
  let worker,
    result,
    selected = 0
  root.innerHTML = `<form class="dn">
    <div class="dn-top"><div><div class="dn-eyebrow">ARCHAEOLOGY / PET QUEST</div><h2>Dino &amp; idols</h2></div>
    <span class="dn-badge">${demo ? 'Example' : 'Your build'} · Lv ${p.level} · A${p.asc}</span></div>
    <p class="dn-hint">${demo ? 'Try this sample with maxed Archaeology upgrades, or load your build. ' : ' '}Compare Dino XP, stage clears and the time to finish your idols. Changes here stay separate from your saved build.</p>
    <div class="dn-grid"><div class="dn-controls">
    <section class="dn-card"><div class="dn-head"><h3>Stat points</h3><output id="dn-spent"></output></div>
    <div class="dn-fields dn-stats">${names.map((name, i) => (limits[i] ? input('stat' + i, name, p.stats[i], limits[i]) : '')).join('')}</div>
    <div class="dn-actions"><button type="button" data-reset>Restore split</button>${select(
      'size',
      'Final digs',
      [
        [250, '250'],
        [600, '600'],
        [2000, '2,000'],
      ],
      600,
    )}</div>
    <button type="submit" class="primary full" id="dn-run">Find best Dino build</button>
    <button type="submit" id="dn-quick">Simulate my split only</button>
    <div role="status" id="dn-phase"></div><p role="alert" class="dn-error" hidden></p>
    </section>
    <section class="dn-card"><h3>Quest &amp; income</h3>
    <p class="dn-hint">Each stage you clear from stage ${firstDinoStage} onward gives Dino 1 XP. Enter your progress and the hourly income from your gem sheet.</p>
    <div class="dn-fields">
      ${select('rank', 'Current rank', [[0, 'Locked / unknown'], ...Array.from({ length: 11 }, (_, i) => [i + 1, String(i + 1)])], rank ?? 0)}
      ${input('xp', 'Current XP', demo ? 20000 : 0, 10000000)}
      ${input('income', 'Income per hour', demo ? 15000 : '', 1e12, 0, false, 'any')}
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
        'Idol caps at',
        [
          [0, 'Current rank'],
          [9, 'Rank 9'],
          [10, 'Rank 10'],
          [11, 'Rank 11'],
        ],
        rank === 11 ? 11 : 10,
      )}
    </div>
    <label class="dn-check"><input type="checkbox" name="t2" ${rank === 11 ? 'checked' : ''}> D10 T2 · Melting Gibbous unlocks rank 11</label>
    <details><summary>XP and cap adjustments</summary>
    <div class="dn-fields">
    ${input('reduction', 'Quest cost reduction (%)', 0, 99, 0, true, 'any')}
    ${input('next', 'Next rank XP total', '', 1e7, 1, false)}
    ${input('extra', 'Extra Aphrodite cap', 0, 1000)}
    </div>
    <button type="button" class="outlined" data-buns>Use Polychrome Buns (−4%)</button>
    <p class="dn-hint" id="dn-cost" aria-live="polite"></p>
    <p class="dn-hint">Use the active Buns bonus. Ignore greyed-out previews. Leave the XP total blank for rounded amounts like 317k. An exact total overrides the next rank only. Add any extra Aphrodite levels from the Exchange.</p></details>
    </section>
    <section class="dn-card"><h3>Idols &amp; fragments</h3>
    <p class="dn-hint" id="dn-source">${p.idols ? 'Check imported levels below, especially A1 and A2.' : 'Paste a game export or enter your idol levels.'} Enter spendable fragments below. Zero assumes none saved.</p>
    <div class="dn-fields dn-stats">${amounts.map((name, i) => input('bal' + i, name, p.fragments?.[i] ?? 0, 1e15, 0, true, 'any')).join('')}</div>
    <details class="dn-import"><summary>Import idol counts</summary>
     <p class="dn-hint">Paste game JSON to fill idol levels and Dino rank only. Check the rank and current XP afterwards.</p>
     <textarea aria-label="Game export for idols" rows="3" placeholder="Paste game JSON"></textarea><button type="button" data-load>Read idol counts</button><p role="status" id="dn-load"></p>
    </details>
    ${inventory(p)}
    <p class="dn-hint">Each row shows the cap at your selected rank. Blank levels keep the full idol estimate pending. Treat the later export slots as provisional. Editing levels changes the budget only.</p>
    ${demo ? '' : '<button class="outlined" type="button" data-save-dino>Save Dino inputs</button><p id="dn-save-note" role="status" class="dn-hint"></p>'}
    </section>
    </div>
    <div class="dn-output">
    <section class="dn-card dn-results" id="dn-results"></section>
    <details class="dn-card"><summary>How the estimates work</summary>
    <p>Dino earns 1 XP for clearing stage ${firstDinoStage} and 1 more for each stage cleared after it. Reaching a stage only counts once you break its last block.</p>
    <p>All builds run until stamina runs out. Cooldowns and the Speed Mod Pool carry into the next dig. The search compares total quest XP per 1,000 attack ticks with average stages cleared. It screens a sample of legal allocations, then checks finalists on fresh digs.</p>
    <p>Tick rates count attack swings. If your sheet reports banked seconds, select that unit instead. The conversion uses each build’s simulated seconds per tick. Long waits assume a stable Speed Mod Pool pattern.</p>
    <p>The same digs earn XP and all fragment types. The longest wait sets the finish time. Each remaining idol is budgeted at the late-game cap of 999 fragments. Lower prices or free tokens reduce the bill. Estimates hold upgrades and income fixed and exclude time for locked prerequisites.</p>
    <p>Based on the <a href="https://shminer.miraheze.org/wiki/Pets#Pet_Quest_XP_Requirements" target="_blank" rel="noopener">pet quest table</a> and <a href="https://shminer.miraheze.org/wiki/Archaeology#Idols" target="_blank" rel="noopener">idol caps</a>. Thanks to the players who suggested comparing shorter digs and idol finish times.</p></details>
    </div></div>
    </form>`
  const form = root.querySelector('form')
  const find = (s) => form.querySelector(s)
  const field = (k) => form.elements.namedItem(k)
  const val = (k) => (field(k).value === '' ? null : field(k).valueAsNumber)
  const pick = (k) => Number(field(k).value)
  const stats = () => limits.map((lim, i) => (lim ? val('stat' + i) : 0))
  const $out = find('#dn-results')
  const run = find('#dn-run')
  const phase = find('#dn-phase')
  const error = find('.dn-error')
  function showError(msg) {
    error.textContent = msg
    error.hidden = !msg
  }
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
        : (s.next ? 'Entered target' : 'Estimated target') +
          ' for rank ' +
          (s.rank + 1) +
          ' · ' +
          fmt(s.next || +field('next').placeholder) +
          ' XP · ' +
          fmt(Math.max(0, (s.next || +field('next').placeholder) - s.xp)) +
          ' left'
    const used = stats().reduce((a, b) => a + b, 0)
    find('#dn-spent').textContent = used + ' / ' + budget(p)
    find('#dn-spent').classList.toggle('dn-error', used > budget(p))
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
    if (!result) {
      $out.innerHTML = `<div class="dn-eyebrow">SIMULATION</div><h3>Which split earns more?</h3><p>Run the search to compare your allocation with the best rates found for Dino XP and stage clears. Set your income to convert the ticks into time.</p>`
      return
    }
    show(s)
  }
  function show(s) {
    const r = result,
      best = r.pick,
      now = r.current
    const top = r.comparison?.better ? 1 : 0
    const keys = r.only ? ['current'] : builds
    const b = r[builds[selected]]
    const diff = r.comparison?.delta
    const takeaway = !Math.max(...keys.map((k) => r[k].rate))
      ? 'No eligible clears in the final sample. Try a stronger build.'
      : r.only
        ? 'Your split'
        : top
          ? now.rate
            ? `+${fmt((diff / now.rate) * 100, 1)}% vs your split`
            : 'The search reached Dino XP stages.'
          : diff < -r.comparison.margin
            ? 'Your split earned more in the final check.'
            : 'No clear gain over your split.'
    const ratio = (a, b) => (b ? 100 * (a / b - 1) : 0)
    const tallest = Math.max(...keys.map((k) => r[k].rate), 0.00001)
    const timeFor = (t) => time(hours(t, s.income, s.basis, b))
    const summary = `<div class="dn-eyebrow">DINO XP / 1,000 TICKS</div>
      <div class="dn-score"><strong>${fmt(r[builds[top]].rate, 3)}</strong><b>${takeaway}</b></div>
      <p class="dn-hint">${r.only ? 'Run the full search to compare builds.' : 'Select a build for its stat split and waiting times.'}</p>
      ${keys
        .map(
          (
            k,
            i,
          ) => `<button type="button" class="dn-pick" data-row="${i}" aria-pressed="${i === selected}">
        <span><b>${rowNames[i]}</b><strong>${fmt(r[k].rate, 3)}</strong></span>
        <span class="dn-rail"><span style="width:${(100 * r[k].rate) / tallest}%"></span></span>
        <span><small>${fmt(r[k].avg, 1)} clears/dig</small><small>${fmt(r[k].ticks)} ticks/dig</small></span>
        <span><small>${fmt(
          r[k].frags.reduce((a, v) => a + v, 0),
          1,
        )} total fragments / 1K ticks</small></span></button>`,
        )
        .join('')}
       ${r.vsDepth?.better && best.ticks < r.depth.ticks && r.depth.rate > 0 ? `<p class="dn-good">Dino earns ${fmt(ratio(best.rate, r.depth.rate), 1)}% more XP per tick than the stage build. Its digs use ${fmt(-ratio(best.ticks, r.depth.ticks), 1)}% fewer ticks on average.</p>` : ''}
       ${!r.only && best.stats.join() === r.depth.stats.join() ? '<p class="dn-hint">Both searches picked the same allocation.</p>' : ''}
       <h3>${rowNames[selected]}</h3>
       <div class="dn-split">${b.stats.map((v, i) => (limits[i] ? `<span>${abbrev[i]}<b>${v}</b></span>` : '')).join('')}</div>
       <p class="dn-hint">${fmt(100 * b.hit, 1)}% of digs cleared S${firstDinoStage}. Peak clear S${b.peak}. ${fmt(b.secondsPerTick * 1000)} banked seconds per 1,000 attack ticks.</p>
       <small>${r.only ? 'Your split' : r.tested + ' allocations'} · ${fmt(r.n)} ${r.only ? 'digs' : 'fresh digs per finalist'} · seed ${r.seed}</small>
       ${r.only ? '' : `<details><summary>How close was the result?</summary><p>Against your split, the Dino search gained ${fmt(diff, 3)} ± ${fmt(r.comparison.margin, 3)} quest XP per 1,000 ticks. The range estimates random variation from paired digs at roughly 95% confidence. Game mechanics and future upgrades can still change the result.</p></details>`}`
    let detail = ''
    try {
      if (!s.rank)
        detail =
          '<p class="dn-warn">Choose your unlocked Dino rank to estimate waiting times. Rates above assume the quest is active.</p>'
      else if (!form.checkValidity())
        detail = '<p class="dn-warn">Check your inputs to update waiting times.</p>'
      else {
        const totals = project(s, b, s.goal)
        const rankByTime = (x) => (s.basis === 'seconds' && s.income ? x.secondsPerTick : 1)
        let race = ''
        if (!r.only && totals.both !== null && totals.both !== 0) {
          const candidates = keys
            .map((k, i) => {
              const plan = project(s, r[k], s.goal)
              return { i, plan, clock: plan.both * rankByTime(r[k]) }
            })
            .sort((a, b) => a.clock - b.clock)
          const leader = candidates[0]
          const finishLabel = (n) =>
            s.income
              ? time(hours(n.plan.both, s.income, s.basis, r[keys[n.i]]))
              : short(n.plan.both) + ' ticks'
          if (Number.isFinite(leader.clock)) {
            race = `<div class="dn-race"><b>Time to finish both goals</b>${candidates.map((c) => `<div><span>${rowNames[c.i]}</span><strong>${finishLabel(c)}</strong></div>`).join('')}
            <small>One fixed split per estimate. The slowest requirement sets the finish time.</small></div>`
          }
        }
        const deadline = (name, t, note) =>
          `<div class="dn-deadline"><div><b>${name}</b><small>${note}</small></div><div><strong>${t === 0 ? 'Done' : t === null ? 'Pending' : !isFinite(t) ? 'No yield' : s.income ? timeFor(t) : short(t) + ' ticks'}</strong><small>${t > 0 && isFinite(t) && s.income ? fmt(t) + ' ticks' : ''}</small></div></div>`
        detail = `<h3>Waiting times</h3>
          ${[9, 10, ...(field('t2').checked ? [11] : [])]
            .map((n) => {
              const a = project(s, b, n)
              return deadline('Dino ' + n, a.quest, a.xp ? fmt(a.xp) + ' XP left' : 'Rank reached')
            })
            .join('')}
          ${deadline('Idol fragments at rank ' + s.goal, totals.farm, totals.farm === null ? 'Fill missing idol levels' : 'Fragment farming only')}
          ${deadline('All idols + Dino ' + s.goal, totals.both, totals.limiting && totals.both ? 'Last to finish · ' + totals.limiting : 'XP and fragments run together')}
          <p class="dn-hint">${s.income ? fmt(s.income, 2) + (s.basis === 'seconds' ? ' banked seconds' : ' attack ticks') + ' per hour.' : 'Add your hourly rate to show time.'} No yield means the sample earned none.</p>
          ${race}
          <h3>Idol budget · rank ${s.goal}</h3>
          <table><thead><tr><th>Type</th><th>Frags<br>/ 1K ticks</th><th>Frags<br>needed</th><th>Ticks<br>left</th></tr></thead><tbody>
          ${totals.rows.map((x) => `<tr class="${x.name === totals.limiting ? 'dn-slow' : ''}"><td>${x.name}</td><td>${fmt(x.rate, 1)}</td><td>${short(x.need)}</td><td>${short(x.ticks)}</td></tr>`).join('')}</tbody></table>
          <p class="dn-hint">Up to 999 fragments per remaining idol, less what you already have. This covers A${p.asc} and earlier tiers. Locked prerequisites may add time.</p>`
      }
    } catch (e) {
      detail = `<p class="dn-warn">${e.message}</p>`
    }
    $out.innerHTML = summary + detail
  }
  function stop() {
    worker?.terminate()
    worker = null
    run.textContent = 'Find best Dino build'
    find('#dn-quick').disabled = false
    phase.textContent = ''
  }
  function invalidate() {
    stop()
    result = null
    showError('')
    refresh()
  }
  form.oninput = (e) => {
    if (e.target.matches('textarea')) return
    showError('')
    if (e.target.name === 't2' && field('t2').checked) field('goal').value = 11
    if (e.target.name === 'rank') {
      field('xp').value = 0
      field('next').value = ''
    }
    if (/^(stat|size)/.test(e.target.name)) invalidate()
    else refresh()
  }
  form.onclick = (e) => {
    const btn = e.target.closest('[data-row]')
    if (btn) {
      selected = Number(btn.dataset.row)
      refresh()
      find('[data-row="' + selected + '"]').focus({ preventScroll: true })
    }
  }
  find('[data-buns]').onclick = () => {
    field('reduction').value = '4'
    field('reduction').dispatchEvent(new Event('input', { bubbles: true }))
  }
  find('[data-reset]').onclick = () => {
    p.stats.forEach((v, i) => {
      if (limits[i]) field('stat' + i).value = v
    })
    invalidate()
  }
  find('[data-load]').onclick = () => {
    const note = find('#dn-load'),
      paste = find('textarea')
    try {
      const input = parseSave(paste.value)
      if (!input.idols?.length) throw Error()
      for (const i of slots) field('idol' + i).value = input.idols[i] ?? ''
      if (input.from?.includes('dino') || input.ext.dino > 0 || demo) {
        field('rank').value = Math.max(0, input.ext.dino)
        field('xp').value = 0
        field('next').value = ''
        field('t2').checked = input.ext.dino === 11 || (!demo && field('t2').checked)
        field('goal').value = field('t2').checked ? 11 : 10
      }
      if (demo) {
        amounts.forEach((_, i) => {
          field('bal' + i).value = 0
        })
        field('income').value = ''
      }
      note.textContent = demo
        ? 'Counts loaded for the A0 example only. Open your IOM Tools backup first for your miner and Ascension.'
        : 'Counts loaded. Check rank, XP and balances. The simulation keeps the bonuses from your saved build.'
      find('#dn-source').textContent = note.textContent
      paste.value = ''
      refresh()
    } catch {
      note.textContent = 'Use a game export that includes idols_array.'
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
  form.onsubmit = (e) => {
    e.preventDefault()
    if (worker) {
      stop()
      return
    }
    try {
      showError('')
      const profile = validate({ ...p, stats: stats() })
      result = null
      refresh()
      worker = makeWorker()
      find('#dn-quick').disabled = true
      run.textContent = 'Cancel search'
      phase.textContent = 'Starting simulation…'
      worker.onmessage = ({ data }) => {
        if (data.status) {
          phase.textContent = data.status + '…'
          return
        }
        stop()
        if (data.error) {
          showError(data.error)
          return
        }
        result = data.result
        selected = result.comparison?.better ? 1 : 0
        refresh()
        $out.scrollIntoView({ block: 'start' })
      }
      worker.onerror = () => {
        stop()
        showError(
          'Could not start the simulation. Open this page in a browser with workers enabled.',
        )
      }
      worker.postMessage({
        profile,
        only: e.submitter?.id === 'dn-quick',
        n: pick('size'),
      })
    } catch (e) {
      stop()
      showError(e.message)
    }
  }
  // This is a local planning scenario, separate from My Game and submissions.
  // Match the imported inventory, so a new export wins over stale manual levels.
  if (!demo) {
    const key = 'iom-tools:dino:v1'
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
      note.textContent =
        last === JSON.stringify(values())
          ? 'Saved in this browser. Check XP and balances before running.'
          : 'Dino inputs only. Your My Game build stays unchanged.'
    }
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      // Early previews saved a configurable threshold immediately before t2.
      if (Array.isArray(saved?.fields) && saved.fields.length === inputs.length + 1) {
        const i = inputs.indexOf(field('t2'))
        if (['110', '111'].includes(saved.fields[i])) saved.fields.splice(i, 1)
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
          find('#dn-source').textContent =
            'Restored your saved Dino inputs. Check the levels and spendable balances.'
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
        note.textContent = 'Could not save Dino inputs in this browser.'
      }
    }
    form.addEventListener('input', status)
    for (const selector of ['[data-load]', '[data-reset]'])
      find(selector).addEventListener('click', status)
    status()
  }
  refresh()
  return stop
}
