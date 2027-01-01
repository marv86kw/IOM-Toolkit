import { unpack } from './dev.js'
import { toolkitVersion } from './community-rules.js'
import { combinedGains, matched, methods, types, score, inspect, error, benchmarkSets, archivedScores } from './lab-core.js'
import { labels } from './pilot-data.js'
import { externalPins } from './external.js'

const benchmarkVersion = 'v0.8.0'
const names = {
  old: 'v0.5.1',
  shared: 'v0.6.0–1',
  v062: 'v0.6.2',
  v072: 'v0.7.2',
  live: benchmarkVersion,
  lobo: 'Lobo',
  simen: 'Lobo + SimenB',
}
const ink = {
  old: '#b7a5ff',
  shared: '#88baff',
  v062: '#d4dcf0',
  v072: '#ff9b75',
  live: '#76e0bf',
  lobo: '#fac36f',
  simen: '#ff96ac',
}
const axis = { total: 'Total fragments', ...labels }
const fmt = (n, d = 1) =>
  Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '—'
const pct = (n, signed = false, d = 2) =>
  Number.isFinite(n) ? (signed && n > 0 ? '+' : '') + n.toFixed(d) + '%' : '—'
const short = (n) =>
  Math.abs(n) >= 1e6
    ? fmt(n / 1e6, 2) + 'M'
    : Math.abs(n) >= 1e3
      ? fmt(n / 1e3, 1) + 'k'
      : fmt(n, 1)
const safe = (t) => String(t).replace(/[&<>"']/g, (k) => '&#' + k.charCodeAt(0) + ';')
const compact = { old: '0.5.1', shared: '0.6', v062: '0.6.2', v072: '0.7.2', live: '0.8.0', lobo: 'Lobo', simen: 'L + S' }
const model = (m) =>
  `<span class="lab-key" data-compact="${compact[m]}" style="--ink:${ink[m]}">${names[m]}</span>`
const grid = (head, body) =>
  `<div class="scroll"><table><thead><tr>${head.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${body.map((a) => '<tr>' + a.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`
const choose = (id, label, options) =>
  `<label>${label}<select id="${id}">${options.map(([key, v]) => `<option value="${safe(key)}">${safe(v)}</option>`).join('')}</select></label>`
const svg = (label, w, h, s) =>
  `<svg role="img" aria-label="${safe(label)}" viewBox="0 0 ${w} ${h}">${s}</svg>`
const line = (x, y, a, b, color = '#3a4055', more = '') =>
  `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}" stroke="${color}" ${more}/>`
const text = (x, y, s, anchor = 'middle', fill = '#bfc4d7') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}">${safe(s)}</text>`
const dot = (x, y, c, title, r = 4) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#101119"><title>${safe(title)}</title></circle>`
const cellName = (r) => r.id + ' · L' + r.level + ' · ' + fmt(r.seconds) + ' s'

export function reviewFlags(entry) {
  const box = document.createElement('div')
  box.className = 'lab-review'
  for (const w of inspect(entry)) {
    const title = document.createElement('strong'),
      info = document.createElement('p')
    title.textContent =
      '#' +
      entry.seq +
      ' · L' +
      w.level +
      ' · ' +
      fmt(w.seconds) +
      ' seconds' +
      (w.xp != null ? ' · ' + (w.rounded ? '≈' : '') + short(w.xp) + ' XP' : '')
    info.textContent = [
      ...w.flags,
      ...(w.missed.length
        ? [
            'Missing ' +
              w.missed.map((k) => labels[k]).join(', ') +
              '. Total fragment error is unavailable.',
          ]
        : []),
      w.valid ? 'Build can be replayed.' : 'Excluded from comparisons.',
    ].join(' ')
    box.append(title, info)
  }
  return box
}

function historyChart(cells) {
  if (!cells.length) return '<p>No matched positive fragment readings in this selection.</p>'
  const releases = ['old', 'shared', 'v062', 'v072', 'live']
  const series = releases.map((m) => score(cells, m).mape)
  const cap = Math.max(0.2, Math.ceil(Math.max(...series) * 6) / 5)
  const x = (i) => 68 + i * 74,
    y = (v) => 131 - (100 * v) / cap
  let s = ''
  for (const t of [0, 0.25, 0.5, 0.75, 1])
    s +=
      line(47, y(t * cap), 388, y(t * cap)) + text(42, y(t * cap) + 4, fmt(t * cap, 2) + '%', 'end')
  series.forEach((v, i) => {
    if (i) s += line(x(i - 1), y(series[i - 1]), x(i), y(v), '#76e0bf', 'stroke-width="2.5"')
    s +=
      dot(x(i), y(v), '#76e0bf', pct(v), 4.5) +
      text(x(i), y(v) - 10, pct(v), 'middle', '#effff9') +
      text(x(i), 151, names[releases[i]])
  })
  return svg(
    'Fragment MAPE by IOM Tools release. ' + series.map((v) => pct(v)).join(', '),
    400,
    160,
    s,
  )
}
function heat(rows, exact) {
  const body = types.map((k) => {
    const cells = matched(rows, [k], exact)
    return [
      axis[k],
      ...methods.map((m) => {
        const v = score(cells, m).bias
        return v == null
          ? '—'
          : `<span class="lab-heat" style="background:rgba(${v >= 0 ? '248,171,99' : '123,176,255'},${(Math.min(1, Math.abs(v) / 15) * 0.45 + 0.05).toFixed(3)})">${pct(v, true, 1)}</span>`
      }),
    ]
  })
  return grid(['Fragment', ...methods.map(model)], body)
}
function scatter(cells) {
  if (!cells.length) return '<p>No positive, matched observations for this reward.</p>'
  const vals = cells.flatMap((c) =>
    [c.actual, ...methods.map((m) => c.sim[m])].map((x) => (1000 * x) / c.seconds),
  )
  const max = Math.max(...vals),
    min = Math.min(...vals),
    pad = Math.max(0.1 * (max - min), 0.02 * max),
    lo = Math.max(0, min - pad),
    hi = max + pad
  const p = (v) => (111 * (v - lo)) / (hi - lo)
  return (
    '<div class="lab-small">' +
    methods
      .map((m) => {
        let s =
          line(38, 125, 149, 125) +
          line(38, 125, 38, 14) +
          line(38, 125, 149, 14, '#8991ab', 'stroke-dasharray="4 3"')
        for (const v of [lo, hi])
          s += text(34, 129 - p(v), short(v), 'end') + text(38 + p(v), 141, short(v))
        const result = score(cells, m)
        for (const c of cells) {
          const a = (1000 * c.actual) / c.seconds,
            e = (1000 * c.sim[m]) / c.seconds
          s += dot(
            38 + p(a),
            125 - p(e),
            ink[m],
            c.id + ' · ' + fmt(a) + ' observed · ' + fmt(e) + ' forecast',
            3.6,
          )
        }
        return `<div>${model(m)}${svg(names[m] + ' · expected vs observed', 174, 149, s)}<small>SD ${pct(result.sd, false, 1)}</small></div>`
      })
      .join('') +
    '</div>'
  )
}

function density(row, key) {
  const a = row.fields[key].actual
  const series = methods.map((m) => row.draws[m]?.[key])
  if (series.some((x) => !x?.length))
    return '<p>Distribution available for windows up to 250,000 seconds.</p>'
  const all = series.flat(),
    lo = Math.min(a, ...all),
    hi = Math.max(a, ...all),
    N = 32
  const extent = (hi - lo || 1) * 1.06,
    left = lo - 0.03 * extent
  const pos = (v) => (v - left) / extent
  const bins = series.map((set) =>
    set.reduce((a, v) => {
      a[Math.floor(N * pos(v))]++
      return a
    }, Array(N).fill(0)),
  )
  const peak = Math.max(...bins.flat(), 1)
  let s = ''
  const x = (v) => 6 + pos(v) * 314
  methods.forEach((m, i) => {
    const sorted = series[i].slice().sort((a, b) => a - b)
    const cut = (q) => sorted[Math.floor(q * (sorted.length - 1))]
    const y = i * 64 + 15
    s +=
      text(6, y, names[m], 'start', ink[m]) +
      text(
        320,
        y,
        short(cut(0.1)) +
          ' – ' +
          short(cut(0.9)) +
          '  ·  ' +
          pct((100 * sorted.filter((v) => v < a).length) / sorted.length, false, 0) +
          ' below',
        'end',
      )
    s += line(6, y + 40, 320, y + 40)
    bins[i].forEach((v, j) => {
      const h = (33 * v) / peak
      s += `<rect x="${6 + (j * 314) / N}" y="${y + 40 - h}" width="${314 / N - 1}" height="${h}" rx="1" fill="${ink[m]}"><title>${v} of ${sorted.length} windows</title></rect>`
    })
    s += line(x(a), y + 4, x(a), y + 41, '#ffffff', 'stroke-width="1.6"')
  })
  const baseline = methods.length * 64 + 17
  s +=
    text(6, baseline, short(lo), 'start') +
    text(163, baseline, short((lo + hi) / 2)) +
    text(320, baseline, short(hi), 'end')
  return svg('Simulated ' + axis[key] + ' per window. Observed ' + fmt(a), 326, baseline + 6, s)
}

function explainXP(row) {
  const trace = row.xpBridge
  if (!trace)
    return '<p>This archive predates block tracking. Replay a saved build to see the breakdown.</p>'
  const blocks = trace.blocks
    .filter((b) => b.liveCount || b.loboCount)
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
  const sum = (key) => blocks.reduce((s, b) => s + b[key], 0)
  const signed = (x) => (x >= 0.05 ? '+' : '') + fmt(Math.abs(x) < 0.05 ? 0 : x)
  const max = Math.max(1, ...blocks.map((b) => Math.abs(b.net)))
  const line = (b) => {
    const w = (50 * Math.abs(b.net)) / max
    return `<div class="lab-effect"><span>${safe(b.label)}</span><div><i style="left:${b.net < 0 ? 50 - w : 50}%;width:${w}%;background:${b.net < 0 ? ink.live : ink.lobo}"></i></div><b>${signed(b.net)}</b></div>`
  }
  return `<section class="lab-bridge"><h2>Where the XP gap comes from</h2>
    <p>Per 1,000 banked seconds, IOM Tools expects <b>${fmt(sum('current'))}</b> XP and both Lobo models expect <b>${fmt(sum('upstream'))}</b>. Each bar shows Lobo minus IOM Tools. Bars on the left mean higher IOM Tools forecasts. Bars on the right mean higher Lobo forecasts.</p>
    ${blocks.slice(0, 6).map(line).join('')}
    <p>Using the v0.6.0–1 rules changes XP by ${signed(sum('combat'))}. Applying Lobo’s ${fmt(trace.multiplier, 3)}× Gleaming reward at ${pct(100 * trace.chance)} adds ${fmt(sum('gleam'))}. Reward rolls account for the remaining ${signed(sum('rolls'))}.</p>
    <details><summary>All simulated blocks</summary>
    ${grid(
      [
        'Block',
        'IOM breaks',
        'Lobo breaks',
        'IOM XP',
        'Lobo XP',
        'Earlier rules',
        'Gleaming',
        'Rolls',
        'Gap',
      ],
      blocks.map((b) => [
        safe(b.label),
        fmt(b.liveCount, 2),
        fmt(b.loboCount, 2),
        fmt(b.current),
        fmt(b.upstream),
        signed(b.combat),
        signed(b.gleam),
        signed(b.rolls),
        signed(b.net),
      ]),
    )}
    <p>The earlier rules change combat, chance precision and XP payouts. The counters show total XP. They cannot identify which blocks paid differently in the actual dig.</p>
    </details></section>`
}

function totalsPanel(rows, exact) {
  const data = combinedGains(rows, exact)
  if (!data) return ''
  const { actual, predictions, seconds, count, approx } = data
  return `<details class="card lab-section" open><summary>XP and fragments over ${fmt(seconds)} banked seconds</summary>
    <p>${rows.length === 1 ? 'This run includes XP and all fragment types.' : count + ' of ' + rows.length + ' windows have both XP and a full fragment breakdown.'} ${approx ? 'Some counters are rounded.' : ''}</p>
    ${grid(
      ['Model', 'XP', 'Fragments', 'XP / frag'],
      [
        ['Observed', short(actual.xp), short(actual.fragments), fmt(actual.ratio, 2)],
        ...methods.map((m) => [
          model(m),
          ...['xp', 'fragments', 'ratio'].map((k) => {
            const n = predictions[m][k]
            return n == null ? '—' : (k === 'ratio' ? fmt(n, 2) : short(n)) +
              '<br><small>' + pct(error(n, actual[k]), true) + '</small>'
          }),
        ]),
      ],
    )}
    <p>Percentages compare totals with observed gains. If XP and fragments are both high or low while XP per fragment is close, check how many blocks the model clears per second. Opposite errors can cancel across windows.</p>
  </details>`
}

function view(root, data, { exact }) {
  const { rows, skips, digs, trials } = data
  if (!rows.length) {
    root.innerHTML = '<p>No eligible runs. ' + skips.map((s) => safe(s.reason)).join(' · ') + '</p>'
    return
  }
  const options = [['all', rows.length === 1 ? '1 run' : 'All ' + rows.length + ' runs']]
  if (rows.length > 2) options.push(['long', '60k+ seconds'], ['recent', 'Last two listed runs'])
  const builds = new Set(rows.map((r) => r.build))
  if (builds.size > 1)
    for (const b of builds) {
      const r = rows.find((r) => r.build === b)
      options.push(['b' + b, 'L' + r.level + ' · Gleaming ' + r.rank + ' · build ' + b])
    }
  root.innerHTML = `<div class="lab-options">${choose('labGroup', 'Include', options)}<label class="lab-toggle"><input id="labExact" type="checkbox" ${exact ? 'checked' : ''}> Exact readings only</label></div>
    <div class="lab-overview"></div><div class="lab-panels"></div>
    <section class="card lab-section"><h2>Expected vs observed</h2>
    <p>Each dot is a run per 1,000 net banked seconds. Observed gain runs across, predicted gain runs up. Dots above the diagonal are overestimates.</p>
    <div class="lab-options">${choose(
      'labMetric',
      'Reward',
      [...types, 'total', 'xp'].map((k) => [k, axis[k]]),
    )}<div class="lab-window"></div></div>
    <div class="lab-plots"></div></section>
    <details class="card lab-section"><summary>Run list and replay rules</summary>
      ${grid(
        ['Run', 'Build', 'Level', 'Gleaming', 'Bank spent', 'XP'],
        rows.map((r) => [
          safe(r.id),
          r.build,
          r.level,
          r.rank,
          (r.rounded ? '≈' : '') + fmt(r.seconds),
          r.fields.xp ? (r.fields.xp.approx ? '≈' : '') + short(r.fields.xp.actual) : '—',
        ]),
      )}
      <p>The forecast is long-run yield scaled by net bank spend. The selected readings are shared by every engine. Zero and missing values have no percentage score. Exact mode removes abbreviated bank spends and rounded readings. XP requires an unchanged level.</p>
      <p>${fmt(digs)} digs per run and engine, starting at seed 170000. v0.5.1 and both upstream ports roll rewards. Later IOM releases average reward rolls. The histograms always roll rewards over ${trials} separate paths, with a warm-up dig and a randomized start. Each path uses the displayed window length. The starting position and rounding can affect short runs.</p>
      <p>v0.6.0 removed the Gleaming XP bonus. v0.6.1 corrected a stat cap and shares its reward engine. v0.6.2 rolls crits on crosshairs and carries cooldowns between digs. v0.7.2 adds delayed Auto-Taps and fractional cooldowns. v0.8.0 revises crosshair timing, roll precision and armor. Refreshing Flurry adds time and refreshing Quake adds strikes. Unused ability counters carry into the next dig. Field replays assume all unlocked abilities are on.</p>
      <p><a href="${externalPins.lobo}" target="_blank" rel="noreferrer">Lobo · 7de0f2d</a> and <a href="${externalPins.simen}" target="_blank" rel="noreferrer">Lobo + SimenB · 59702b1</a> use the earlier Gleaming calculation for both XP and fragments. SimenB adds OB38, OB66 and Founder bonuses. Both use the same combat rules, so their XP results overlap.</p>
      ${skips.length ? '<p>Skipped · ' + skips.map((s) => safe(s.id + ' ' + s.reason)).join(' · ') + '</p>' : ''}
    </details>`
  const q = (s) => root.querySelector(s)
  const metric = q('#labMetric')
  if (matched(rows, ['xp'], exact).length) metric.value = 'xp'
  function paint() {
    const group = q('#labGroup').value,
      precise = q('#labExact').checked
    const selected = rows.filter(
      (r) =>
        group === 'all' ||
        (group === 'long' && r.seconds >= 60000) ||
        (group === 'recent' && rows.slice(-2).includes(r)) ||
        'b' + r.build === group,
    )
    const cells = matched(selected, types, precise),
      xp = matched(selected, ['xp'], precise),
      totals = matched(selected, ['total'], precise),
      divine = matched(selected, ['div'], precise)
    const old = score(cells, 'v072').mape,
      now = score(cells, 'live').mape
    const impact = cells.length
      ? pct(Math.abs(now - old), false, 2).replace('%', '') +
        ' pp ' +
        (now < old ? 'lower' : now > old ? 'higher' : 'change')
      : '—'
    const families = types
      .map((k) => [k, score(matched(selected, [k], precise), 'live').bias])
      .filter((a) => a[1] != null)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    const worst = families[0]
    const winner = (set) =>
      set.length
        ? methods
            .map((m) => ({ m, v: score(set, m).mape }))
            .sort((a, b) => a.v - b.v)
            .filter((v, i, a) => v.v.toFixed(2) === a[0].v.toFixed(2))
            .map((v) => names[v.m])
            .join(' and ')
        : null
    const story =
      totals.length && xp.length
        ? 'Lowest total fragment error · ' + winner(totals) + '. Lowest XP error · ' + winner(xp) + '.'
        : ''
    const count = new Set(cells.map((c) => c.id)).size
    q('.lab-overview').innerHTML = `<div class="lab-kpis">${[
      ['Per-type MAPE', pct(now)],
      ['vs v0.7.2', impact],
      ['XP MAPE', pct(score(xp, 'live').mape)],
    ]
      .map(([k, v]) => `<div><small>${k}</small><strong>${v}</strong></div>`)
      .join('')}</div>
    <p><b>${story}</b></p><p>${cells.length} fragment readings · ${cells.filter((c) => c.approx).length} approximate · ${count} scored run${count === 1 ? '' : 's'}. ${worst ? 'Largest ' + names.live + ' bias is ' + axis[worst[0]] + ' at ' + pct(worst[1], true) + '.' : ''} ${cells.length < 12 ? 'Too few readings for a broad conclusion.' : 'Repeated runs on one build can move the average.'}</p>`
    q('.lab-panels').innerHTML =
      `<div class="lab-grid"><section class="card lab-section"><h2>Fragment error by release</h2><p>Mean absolute percentage error across fragment types and runs. Lower is better.</p>${historyChart(cells)}<small>v0.6.0 and v0.6.1 share the same replay.</small></section>
    <section class="card lab-section"><h2>Replay error by model</h2>
      ${grid(
        ['Model', 'XP', 'Total', 'Divine'],
        methods.map((m) => [
          model(m),
          pct(score(xp, m).mape),
          pct(score(totals, m).mape),
          pct(score(divine, m).mape),
        ]),
      )}
      <p>Mean absolute percentage error · ${xp.length} XP, ${totals.length} total fragment and ${divine.length} Divine readings.</p>
      <details><summary>Per-type error and bias</summary>
      ${grid(
        ['Model', 'MAPE', 'Bias'],
        methods.map((m) => [model(m), pct(score(cells, m).mape), pct(score(cells, m).bias, true)]),
      )}
      <p>Bias averages signed errors across fragment types. Positive values mean overprediction.</p></details></section></div>
    ${totalsPanel(selected, precise)}
    <section class="card lab-section"><h2>Which fragments drift?</h2><p><span class="lab-low">Blue is low</span> · <span class="lab-high">Amber is high</span> · Mean signed error by fragment. L + S is Lobo + SimenB.</p>${heat(selected, precise)}</section>`
    for (const opt of metric.options) opt.disabled = !matched(selected, [opt.value], precise).length
    if (!metric.selectedOptions.length || metric.selectedOptions[0].disabled)
      metric.value = [...metric.options].find((o) => !o.disabled)?.value || ''
    function plot() {
      const key = metric.value,
        c = matched(selected, [key], precise),
        plots = q('.lab-plots')
      const eligible = selected.filter((r) => c.some((f) => f.id === r.id))
      const prior = q('#labRun')?.value
      q('.lab-window').innerHTML = eligible.length
        ? choose(
            'labRun',
            'Run for distribution',
            eligible.map((r) => [r.id, cellName(r)]),
          )
        : ''
      if (!eligible.length) {
        plots.innerHTML = '<p>No comparable readings. Try including rounded counters.</p>'
        return
      }
      const selector = q('#labRun')
      selector.value = eligible.some((r) => r.id === prior) ? prior : eligible.at(-1).id
      plots.innerHTML =
        scatter(c) +
        '<p>SD measures the spread of signed percentage errors across runs. All seven panels use the same axes.</p><div class="lab-focus"></div><div class="lab-why"></div>'
      function focus() {
        const row = eligible.find((r) => r.id === selector.value),
          f = row.fields[key]
        q('.lab-why').innerHTML = key === 'xp' ? explainXP(row) : ''
        q('.lab-focus').innerHTML =
          `<div><h2>What a run can yield</h2><p>White marks the observed gain. Rows show the middle 80% and the share below that gain. Bar heights use the same probability scale.</p>${density(row, key)}</div>
        <div><h2>${axis[key]} · ${safe(row.id)}</h2><p>Observed over ${fmt(row.seconds)} seconds</p><strong class="lab-actual">${f.approx || row.rounded ? '≈' : ''}${fmt(f.actual)}</strong>${grid(
          ['Model', 'Expected', 'Error'],
          methods.map((m) => [model(m), fmt(f.sim[m]), pct(error(f.sim[m], f.actual), true)]),
        )}<p>Each forecast uses the same build. Spread within a model comes from rolls and when a run starts.</p></div>`
      }
      selector.onchange = focus
      focus()
    }
    metric.onchange = plot
    plot()
  }
  q('#labExact').onchange = q('#labGroup').onchange = paint
  paint()
}

function benchmarkTable({ rows }, key) {
  const context = {
    sixBurns: 'One level-97 build, five ability setups. Each burn counts once, including a second Flurry-only burn. Five of these burns also appear in the 15-window study.',
    combined: '10 older windows with saved or reconstructed builds and 5 from one level-97 build. Errors are averaged within each setup, then across all 11 setups.',
    level97: 'One burn per ability setup on the same level-97 build. These five windows are part of the 15-window study.',
  }[key]
  const digs = key === 'sixBurns' ? '12,288' : '6,144'
  const metrics = ['xp', 'total', 'divine']
  const best = metrics.map(k => Math.min(...rows.map(r => r[k])))
  return `<p>${context}</p>
    <p>Mean absolute percentage error · ${digs} digs per setup · Lower is better</p>
    ${grid(
      ['Model', 'XP', 'All fragments', 'Divine'],
      rows.map(row => [
        model(row.model),
        ...metrics.map((key,i) => {
          const result = pct(row[key])
          return result === pct(best[i]) ? '<b class="lab-best">' + result + '</b>' : result
        }),
      ]),
    )}`
}

function showBenchmark(root, sets) {
  root.innerHTML = `<div class="lab-set" role="group" aria-label="Benchmark selection">
    <button type="button" data-set="sixBurns">Six burns · Level 97</button>
    <button type="button" data-set="combined">All 15 windows</button>
    <button type="button" data-set="level97">Level 97 · 5 windows</button>
  </div><div class="lab-scoreboard"></div>`
  const buttons = root.querySelectorAll('button[data-set]')
  const select = key => {
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(button.dataset.set === key))
    root.querySelector('.lab-scoreboard').innerHTML = benchmarkTable(sets[key], key)
  }
  for (const button of buttons) button.onclick = () => select(button.dataset.set)
  select('sixBurns')
}

export function reportView(root, { api, records, archived, exact, pending, review }) {
  let active = true,
    worker,
    generation = 0
  const abort = new AbortController()
  const benchmark = root.ownerDocument.getElementById('modelBenchmark')
  const load = async () => {
    benchmark.textContent = 'Loading benchmark…'
    try {
      const url = '/model-benchmark.json?v=' + encodeURIComponent(benchmarkVersion + '-' + toolkitVersion)
      const response = await fetch(url, { credentials:'omit', cache:'no-store', signal:abort.signal })
      if (!response.ok) throw Error()
      const sets = benchmarkSets(await response.json(), benchmarkVersion)
      if (active) showBenchmark(benchmark, sets)
    } catch {
      if (!active) return
      benchmark.textContent = 'Benchmark unavailable. '
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.textContent = 'Retry'
      retry.onclick = load
      benchmark.append(retry)
    }
  }
  if (benchmark) load()
  const scope = archived ? 'My runs' :
    records[0]?.date === 'Local' ? 'Imported runs' :
    records[0]?.submission.profile.version === 'Practice' ? 'Practice runs' : 'Accepted community runs'
  root.innerHTML =
    '<div class="lab-audit"></div>' +
    (records.length ? '<h2 class="lab-source">' + scope + '</h2>' : '') +
    '<div class="lab-loaded" aria-live="polite"></div><div class="lab-data"></div>'
  const info = root.querySelector('.lab-loaded'),
    panel = root.querySelector('.lab-data'),
    audit = root.querySelector('.lab-audit')
  if (pending.length) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Review ' + pending.length + ' pending'
    b.onclick = review
    audit.append(b, reviewFlags(pending[0]))
  }
  if (archived) {
    const details = document.createElement('details')
    details.className = 'card lab-archive'
    details.innerHTML = '<summary>Archive · Five-model benchmark through v0.6.2</summary><div></div>'
    const table = details.querySelector('div')
    let revision = 0
    details.ontoggle = async () => {
      const current = ++revision
      if (!details.open || !active) return table.replaceChildren()
      table.textContent = 'Loading private archive…'
      try {
        const data = JSON.parse(await unpack(api, 'benchmark'))
        if (!active || current !== revision || !details.open) return
        const rows = archivedScores(data.rows)
        table.innerHTML = grid(['Model', 'XP MAPE', 'Total fragment MAPE'],
          rows.map(r => [model(r.model), pct(r.xp), pct(r.total)]))
      } catch {
        if (active && current === revision) table.textContent = 'Private archive unavailable.'
      }
    }
    root.append(details)
  }
  function controls(digs) {
    const div = document.createElement('div')
    div.className = 'lab-actions'
    div.innerHTML = choose('labSize', 'Replay size', [
      ['128', '128 digs · 12 paths'],
      ['512', '512 digs · 32 paths'],
    ])
    const button = document.createElement('button')
    const size = div.querySelector('select')
    size.value = String(digs)
    button.textContent = 'Run again'
    button.onclick = () => run(+size.value)
    div.append(button)
    info.append(div)
  }
  function run(digs = 128) {
    const version = ++generation
    worker?.terminate()
    panel.replaceChildren()
    function stop(message) {
      if (!active || version !== generation) return
      worker?.terminate()
      generation++
      info.textContent = message
      controls(digs)
    }
    const cancel = document.createElement('button')
    cancel.textContent = 'Stop replay'
    cancel.onclick = () => stop('Replay stopped')
    info.textContent = 'Replaying seven models…'
    info.append(cancel)
    try {
      worker = new Worker('/lab-worker.js', { type: 'module' })
    } catch {
      return stop('Replay unavailable.')
    }
    worker.onmessage = ({ data }) => {
      if (!active || version !== generation) return
      if (data.model) {
        info.textContent = 'Run ' + (data.i + 1) + ' / ' + data.total + ' · ' + names[data.model]
        info.append(cancel)
        return
      }
      if (data.failed) return stop('Replay failed. Check the input build and retry.')
      worker.terminate()
      info.textContent =
        data.digs + ' digs per model · ' + data.trials + ' rolled windows · All unlocked abilities on Auto'
      view(panel, data, { exact })
      controls(digs)
    }
    worker.onerror = () => stop('Replay failed.')
    worker.postMessage({ records, digs, trials: digs === 512 ? 32 : 12 })
  }
  if (records.length) run()
  return () => {
    active = false
    abort.abort()
    worker?.terminate()
    root.replaceChildren()
    benchmark?.replaceChildren()
  }
}
