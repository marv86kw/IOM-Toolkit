import { compare, models, methods, keys, names } from './experiment.js'
const combos = {
  combat: ['now', 'live', 'v0.6.1 vs v0.6.2'],
  cross: ['now', 'taps', 'Crosshair changes only'],
  ability: ['taps', 'live', 'Cooldown carryover only'],
  release: ['old', 'now', 'v0.5.1 vs v0.6.0'],
  gleam: ['oldMean', 'now', 'Gleaming rule only'],
  average: ['raw', 'now', 'Reward averaging only'],
  rolls: ['old', 'raw', 'Both with rolled rewards'],
  oldavg: ['old', 'oldMean', 'Averaging under v0.5.1'],
}
const fmt = (v, d = 2) =>
  Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: d }) : '—'
const compact = (n) =>
  Math.abs(n) >= 1e6 ? fmt(n / 1e6, 2) + 'M' : Math.abs(n) >= 10000 ? fmt(n / 1e3, 2) + 'K' : fmt(n)
const pct = (n) =>
  !Number.isFinite(n)
    ? '—'
    : Math.abs(n) < 0.005
      ? '0.00%'
      : (n > 0 ? '+' : '') + n.toFixed(2) + '%'
const mag = (n) => (Number.isFinite(n) ? n.toFixed(2) + '%' : '—')
const text = (tag, value, cls = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = value
  return e
}
function table(headers, rows) {
  const box = text('div', '', 'exscroll'),
    t = document.createElement('table')
  const h = t.createTHead().insertRow()
  for (const cell of headers) h.append(text('th', cell))
  const body = t.createTBody()
  for (const r of rows) {
    const tr = body.insertRow()
    for (const cell of r) tr.insertCell().textContent = cell
  }
  box.append(t)
  return box
}
function bars(title, desc, items, labels) {
  const el = text('section', '', 'exchart')
  el.append(text('h3', title), text('p', desc, 'exquiet'))
  const legend = text('div', '', 'exlegend')
  labels.forEach((s, i) => legend.append(text('span', s, 'color' + i)))
  el.append(legend)
  const max = Math.max(1, ...items.flatMap((it) => it.values.map((x) => Math.abs(x || 0))))
  for (const it of items) {
    const row = text('div', '', 'exline')
    row.append(text('div', it.name, 'exrowname'))
    const tracks = text('div', '', 'extracks'),
      figures = text('div', '', 'exfigures')
    it.values.forEach((err, i) => {
      const track = text('div', '', 'extrack'),
        bar = text('div', '', 'exbar color' + i)
      const width = Number.isFinite(err) ? (48 * Math.abs(err)) / max : 0
      bar.style.width = width + '%'
      bar.style.left = (err < 0 ? 50 - width : 50) + '%'
      track.append(bar)
      tracks.append(track)
      figures.append(text('span', pct(err), 'color' + i))
    })
    row.append(tracks, figures)
    row.setAttribute(
      'aria-label',
      it.name + '. ' + labels.map((s, i) => s + ' ' + pct(it.values[i])).join('. '),
    )
    el.append(row)
  }
  el.append(text('div', 'Under  ←      0      →  Over', 'exaxis'))
  return el
}
function conclusion(c, key, name) {
  if (c.delta == null) return 'Zero observed. Compare the counts directly.'
  const diff = Math.abs(c.delta)
  const intro =
    diff < 0.005
      ? 'Weighted error changed by less than 0.005 points.'
      : name +
        ' ' +
        (c.delta > 0 ? 'cut' : 'raised') +
        ' weighted error by ' +
        diff.toFixed(2) +
        ' percentage points.'
  const winner = c.wins + ' of ' + c.rows.length
  const dir = c.second.bias < 0 ? 'low' : 'high'
  const bias =
    Math.abs(c.second.bias) < 0.005
      ? 'within 0.005% of the observed value'
      : mag(Math.abs(c.second.bias)) + ' ' + dir
  return (
    intro +
    ' ' +
    (c.ties === c.rows.length
      ? c.ties + ' tied. '
      : c.rows.length === 1
        ? c.wins
          ? name + ' was closer. '
          : 'The first estimate was closer. '
        : name +
          ' was closer on ' +
          winner +
          ' runs' +
          (c.ties ? ' with ' + c.ties + ' tied' : '') +
          '. ') +
    'The combined ' +
    names[key] +
    ' estimate was ' +
    bias +
    '.'
  )
}
function download(report, windows, source) {
  const head = [
    'source',
    'run',
    'game',
    'archLevel',
    'gleamRank',
    'bankSeconds',
    'approxBank',
    'metric',
    'model',
    'seed',
    'digs',
    'observed',
    'predicted',
    'errorPct',
    'approxRewardOrTime',
    'displayLowPct',
    'displayHighPct',
  ]
  const rows = [head]
  for (const w of windows)
    for (const k of keys)
      for (const m of methods) {
        const g = w.results[m][k]
        if (g)
          rows.push([
            source,
            w.id,
            w.version,
            w.level,
            w.rank,
            w.bank,
            +w.rounded,
            k,
            models[m].name,
            report.seed,
            report.n,
            g.actual,
            g.predicted,
            g.error,
            +!!g.approximate,
            ...(g.bounds ?? [null, null]),
          ])
      }
  const csv = rows
    .map((r) =>
      r
        .map(
          (x) =>
            '"' +
            String(x ?? '')
              .replace(/^[=+@-]/, (c) => (typeof x === 'number' ? c : "'" + c))
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = 'iom-models-' + report.seed + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function mountExperiment(
  host,
  {
    records,
    source,
    exact = false,
    version = '',
    initial,
    createWorker = () => new Worker('/experiment-worker.js', { type: 'module' }),
  },
) {
  const zone = text('div', '', 'ex')
  host.replaceChildren(zone)
  zone.innerHTML = `
 <div class="exsetup">
 <div class="exintro"><b>Paired replays</b><p class="exquiet"></p></div>
 <label>Digs per build<select data-n><option>128</option><option>512</option><option>1024</option><option>4096</option><option>8192</option><option>32768</option></select></label>
 <label>First seed<input data-seed inputmode="numeric" type="number" min="0" step="1" value="170000"></label>
 <button type="button" class="primary" data-run>Run experiment</button></div>
 <p role="status" data-status class="exquiet"></p>
 <div data-display hidden>
 <div class="extools">
 <label>Compare<select data-pair></select></label>
 <label>Runs<select data-set></select></label>
 <label>Metric<select data-key></select></label>
 </div>
 <div data-output></div>
 </div>`
  const $ = (s) => zone.querySelector(s),
    n = $('[data-n]'),
    seed = $('[data-seed]'),
    status = $('[data-status]'),
    pair = $('[data-pair]'),
    metric = $('[data-key]'),
    set = $('[data-set]'),
    display = $('[data-display]'),
    out = $('[data-output]'),
    run = $('[data-run]')
  let worker = null,
    report = null
  $('.exintro p').textContent =
    source +
    ' · ' +
    (version || 'All game versions') +
    ' · ' +
    (exact ? 'Exact only' : 'Including rounded counters') +
    '. Each model uses the same seeds. Saved forecasts stay separate.'
  for (const [key, value] of Object.entries(combos)) pair.add(new Option(value[2], key))
  const scoped = () => {
    if (set.value === 'long') return report.windows.filter((w) => w.bank >= 50000)
    if (set.value === 'short') return report.windows.filter((w) => w.bank < 50000)
    if (set.value.startsWith('rank'))
      return report.windows.filter((w) => w.rank === Number(set.value.slice(4)))
    if (set.value.startsWith('one')) return [report.windows[+set.value.slice(3)]]
    return report.windows
  }
  function render() {
    const [a, b] = combos[pair.value],
      labels = [models[a].name, models[b].name]
    const wins = scoped(),
      stats = Object.fromEntries(keys.map((k) => [k, compare(wins, k, a, b)]))
    const previous = metric.value
    metric.replaceChildren()
    for (const k of keys) if (stats[k]) metric.add(new Option(names[k], k))
    if (stats[previous]) metric.value = previous
    const key = metric.value,
      c = stats[key]
    out.replaceChildren()
    if (!c) return out.append(text('p', 'No matched readings.'))
    const title = text('div', '', 'exsummary')
    title.append(
      text(
        'div',
        names[key] +
          ' · ' +
          c.rows.length +
          ' of ' +
          wins.length +
          ' runs · ' +
          (c.rows.some((w) => w.rounded) ? '≈ ' : '') +
          fmt(c.bank) +
          ' banked seconds',
        'exeyebrow',
      ),
    )
    const scores = text('div', '', 'exscores')
    for (const [i, value] of [c.first, c.second].entries()) {
      const cell = text('div', '', 'exscore color' + i)
      cell.append(
        text('span', labels[i]),
        text('strong', compact(value.predicted)),
        text('span', pct(value.bias) + ' bias'),
      )
      scores.append(cell)
    }
    const obs = text('div', '', 'exscore')
    obs.append(
      text('span', 'Observed'),
      text('strong', (c.rounded ? '≈' : '') + compact(c.actual)),
      text('span', c.rounded ? c.rounded + ' rounded' : 'Exact'),
    )
    scores.append(obs)
    title.append(scores, text('p', conclusion(c, key, labels[1]), 'exconclusion'))
    out.append(title)
    const info = text('div', '', 'exwhy')
    const factors = [
      ...new Set(
        c.rows.map((w) => +(Math.max(0, Math.min(1, w.chance)) * (w.multi - 1) * 100).toFixed(3)),
      ),
    ]
    const g = compare(c.rows, 'xp', 'oldMean', 'now'),
      fr = compare(c.rows, 'fragments', 'oldMean', 'now')
    const gain = g ? 100 * (g.first.predicted / g.second.predicted - 1) : null
    const example = c.rows[0]
    const why =
      factors.length === 1 &&
      c.rows.every((w) => w.multi === example.multi && w.chance === example.chance)
        ? 'At ' +
          fmt(100 * example.chance) +
          '% Gleaming chance and ' +
          fmt(example.multi) +
          '×, the old XP factor was 1 + ' +
          fmt(example.chance, 5) +
          ' × (' +
          fmt(example.multi) +
          ' − 1). '
        : ''
    info.append(text('h3', 'What drove the difference?'))
    const explain =
      g && Number.isFinite(gain) && gain > 0.005
        ? why +
          'With both engines averaging rewards, v0.5.1 predicts ' +
          mag(gain) +
          ' more XP than v0.6.0. '
        : ''
    if (['combat', 'cross', 'ability'].includes(pair.value)) {
      if (pair.value !== 'ability')
        info.append(
          text(
            'p',
            'Regular auto-taps can crit and gold multiplies that hit. A tap can break a different block while the miner keeps swinging. We assume each remaining block is equally likely. The exact targeting odds and timing still need testing.',
          ),
        )
      if (pair.value !== 'cross')
        info.append(
          text(
            'p',
            'In v0.6.2 each new dig inherits the cooldowns left at the end of the previous dig. The first dig starts ready. Active charges and buffs still reset.',
          ),
        )
      info.append(
        text(
          'p',
          'Both use averaged rewards. Combat changes can alter the sequence of rolls even with matching seeds.',
          'exquiet',
        ),
      )
    } else if (pair.value === 'average' || pair.value === 'oldavg') {
      info.append(
        text(
          'p',
          'The two replays use the same boards and combat. The first replay rolls the rewards. The second uses their expected values. A smaller spread across batches means a steadier estimate, even when a single rolled result happens to be closer.',
        ),
      )
    } else if (!['xp', 'ratio'].includes(key)) {
      info.append(
        text(
          'p',
          'The Gleaming change affects XP. Both engines use the same fragment rule. Any difference with release defaults comes from averaging the reward rolls. Check the Gleaming-only comparison to hold averaging fixed.',
        ),
      )
    } else
      info.append(
        text(
          'p',
          explain +
            (fr && Math.abs(fr.first.predicted - fr.second.predicted) < 1e-6
              ? 'Both give the same fragment total with matched averaging. '
              : '') +
            'v0.6.0 keeps XP Mod and applies Gleaming to fragments. Averaging removes luck from reward rolls that cannot change combat.',
        ),
      )
    if (pair.value === 'release' && ['xp', 'ratio'].includes(key)) {
      const middle = compare(wins, key, 'old', 'oldMean').second.predicted
      const difference = (x) => (Math.abs(x) < 0.005 ? '0' : (x > 0 ? '+' : '') + compact(x))
      info.append(
        text(
          'p',
          'Holding the same runs fixed, averaging under v0.5.1 changes the prediction by ' +
            difference(middle - c.first.predicted) +
            '. Switching the Gleaming rule after that changes it by ' +
            difference(c.second.predicted) +
            '.',
          'exquiet',
        ),
      )
    }
    if (c.rounded)
      info.append(
        text(
          'p',
          'K and M hide digits. Close calls can flip with rounding. Repeating a build refines the simulation estimate without adding new player observations.',
          'exquiet',
        ),
      )
    out.append(info)
    const charts = text('div', '', 'excharts')
    const byMetric = keys
      .filter((k) => stats[k])
      .map((k) => ({ name: names[k], values: [stats[k].first.bias, stats[k].second.bias] }))
    charts.append(
      bars(
        'Bias by reward',
        'Combined prediction versus actual. Zero is a match.',
        byMetric,
        labels,
      ),
    )
    const runBox = text('div', '', 'exruns')
    runBox.append(
      bars(
        names[key] + ' by run',
        'Each pair uses the same counters and duration.',
        c.rows.map((w) => ({
          name: '#' + w.id + ' · ' + compact(w.bank) + ' s',
          values: [w.results[a][key].error, w.results[b][key].error],
        })),
        labels,
      ),
    )
    const scale = key === 'ratio' ? 1 : 1000 / c.bank
    const scoreRows = [
      ['Weighted error', mag(c.first.wape), mag(c.second.wape)],
      ['Signed bias', pct(c.first.bias), pct(c.second.bias)],
      ['MAE', fmt(c.first.mae), fmt(c.second.mae)],
      ['RMSE', fmt(c.first.rmse), fmt(c.second.rmse)],
    ]
    if (key !== 'ratio')
      scoreRows.push([
        'Per 1K seconds',
        fmt(c.first.predicted * scale),
        fmt(c.second.predicted * scale),
      ])
    runBox.append(
      text('h3', 'Error statistics'),
      table(['Measure', ...labels], scoreRows),
      text(
        'p',
        key === 'ratio'
          ? 'Errors in XP per fragment.'
          : 'MAE and RMSE use gains per 1,000 banked seconds. Observed rate was ' +
              fmt(c.actual * scale) +
              '.',
        'exquiet',
      ),
    )
    charts.append(runBox)
    out.append(charts)
    const values = text('details', '', 'exdetail')
    values.append(text('summary', 'Run details and counter precision'))
    for (const w of c.rows) {
      const x = w.results[a][key],
        y = w.results[b][key]
      values.append(
        text(
          'h3',
          '#' +
            w.id +
            ' · Lv ' +
            w.level +
            ' · Gleaming ' +
            w.rank +
            ' · ' +
            (w.rounded ? '≈ ' : '') +
            fmt(w.bank) +
            ' s',
        ),
      )
      const parts = [
        ['Observed', fmt(x.actual), fmt(y.actual)],
        ['Prediction', fmt(x.predicted), fmt(y.predicted)],
        ['Error', pct(x.error), pct(y.error)],
      ]
      if (x.bounds && y.bounds)
        parts.push(['Display range', ...[x, y].map((g) => g.bounds.map(pct).join(' to '))])
      values.append(table(['', ...labels], parts))
    }
    values.append(
      text(
        'p',
        'Display ranges cover rounding or truncation at the visible precision. They exclude random variation. A dash means there is no valid percentage.',
        'exquiet',
      ),
    )
    const math = text('details', '', 'exdetail')
    math.append(
      text('summary', 'How the comparison works'),
      table(
        ['Replay', 'Reward rule'],
        methods.map((m) => [models[m].name, models[m].rule]),
      ),
      text(
        'p',
        'Choose a release pair or isolate one change. Every replay starts with the same seed and carries speed across digs. We scale their rates to each measured bank spend.',
      ),
      text(
        'p',
        'Bias is the combined prediction divided by the combined observation, minus one. Weighted absolute percentage error divides the sum of absolute misses by the sum of observed values. For XP per fragment, bias uses pooled totals and weighted error uses the individual ratios. MAE is the mean absolute error. RMSE gives large misses more weight.',
      ),
      text(
        'p',
        'Missing values stay blank. Fragment totals require every unlocked type. Only same-level windows count for XP. The results describe these runs and cannot establish accuracy for other builds.',
      ),
    )
    const csv = text('button', 'Export paired results · CSV')
    csv.type = 'button'
    csv.onclick = () => download(report, wins, source)
    const spread = text('details', '', 'exdetail')
    spread.append(
      text('summary', 'Simulation stability · 32 batches'),
      text(
        'p',
        'Standard deviation across 32 batches of ' +
          fmt(report.n / 32) +
          ' digs. Smaller values mean less variation between batches. ' +
          (key === 'ratio'
            ? 'Units are XP per fragment.'
            : 'Units are ' + names[key] + ' per 1,000 seconds.') +
          ' This measures repeatability, not the range of a real dig.',
      ),
    )
    spread.append(
      table(
        ['Run', ...labels],
        c.rows.map((w) => ['#' + w.id, ...[a, b].map((m) => fmt(w.spread?.[m]?.[key], 3))]),
      ),
    )
    spread.hidden = !c.rows.some((w) => w.spread)
    out.append(values, spread, math, csv)
  }
  function show(result, first = false) {
    report = result
    const skipped = Object.entries(report.skipped)
      .map(([reason, total]) => total + ' ' + reason)
      .join(' · ')
    status.textContent =
      (report.windows.length
        ? fmt(report.n) +
          ' digs per build · Seed ' +
          report.seed +
          ' · ' +
          report.windows.length +
          ' matched runs · ' +
          report.builds +
          ' build' +
          (report.builds === 1 ? '' : 's')
        : 'No eligible runs. Check the data source and filters.') +
      (skipped ? ' · Skipped ' + skipped : '')
    display.hidden = !report.windows.length
    if (display.hidden) {
      out.replaceChildren()
      return
    }
    const prev = set.value
    set.replaceChildren(new Option('All matched runs', 'all'))
    if (report.windows.some((w) => w.bank >= 50000) && report.windows.some((w) => w.bank < 50000)) {
      set.add(new Option('Long · 50K+ seconds', 'long'))
      set.add(new Option('Short · under 50K', 'short'))
    }
    const ranks = new Set(report.windows.map((w) => w.rank))
    if (ranks.size > 1) for (const r of ranks) set.add(new Option('Gleaming rank ' + r, 'rank' + r))
    report.windows.forEach((w, i) =>
      set.add(new Option('#' + w.id + ' · ' + fmt(w.bank) + ' s', 'one' + i)),
    )
    const sel = first ? 'long' : prev
    if ([...set.options].some((o) => o.value === sel)) set.value = sel
    render()
  }
  for (const control of [pair, set, metric]) control.onchange = render
  function stop() {
    worker?.terminate()
    worker = null
    seed.disabled = n.disabled = false
    run.textContent = 'Run experiment'
  }
  function fail() {
    stop()
    status.textContent = 'Could not run the comparison. Try a smaller batch.'
  }
  for (const control of [n, seed])
    control.oninput = () => {
      if (report && !display.hidden)
        status.textContent =
          'Showing ' +
          fmt(report.n) +
          ' digs per build at seed ' +
          report.seed +
          '. Run again to apply new settings.'
    }
  run.onclick = () => {
    if (worker) {
      stop()
      status.textContent = 'Cancelled. No data changed.'
      return
    }
    if (
      !seed.value ||
      !Number.isSafeInteger(+seed.value) ||
      +seed.value < 0 ||
      +seed.value + +n.value > 2 ** 32
    ) {
      status.textContent = 'Choose a whole seed from 0 to ' + fmt(2 ** 32 - Number(n.value)) + '.'
      return
    }
    try {
      const task = (worker = createWorker())
      run.textContent = 'Cancel'
      seed.disabled = n.disabled = true
      display.hidden = true
      status.textContent = 'Starting paired replays…'
      task.onerror = () => {
        if (worker === task) fail()
      }
      task.onmessage = ({ data }) => {
        if (worker !== task) return
        if (data.failed) return fail()
        if (data.result) {
          stop()
          show(data.result)
          return
        }
        const p = data.progress
        status.textContent =
          'Run ' + p.index + ' · ' + fmt(p.done) + ' of ' + fmt(+n.value) + ' digs per model'
      }
      task.postMessage({ records, options: { n: +n.value, seed: +seed.value, exact, version } })
    } catch {
      fail()
    }
  }
  if (initial) {
    seed.value = initial.seed
    n.value = initial.n
    show(initial, true)
  }
  return () => {
    stop()
    report = null
    host.replaceChildren()
  }
}
