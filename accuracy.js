import { prepare } from './engine.js'
import { blockChecks, clockCheck, displayBounds } from './diagnostics.js'
import { validate } from './profile.js'
import { player } from './player.js'
import { windowKey } from './submission.js'
import { hasXP, number, measures, coveredWindows } from './pilot-data.js'
export const digs = 128
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
function median(a) {
  const s = [...a].sort((x, y) => x - y),
    m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export function buildFor(entry) {
  const {
    profile,
    windows: [w],
  } = entry.submission
  const b = profile.base
  if (w.levelUp === 'changed') throw Error('Build changed during burn')
  if (w.mode !== 'rabbit' || w.manualTaps !== 'none')
    throw Error('Needs rabbit mode without manual taps')
  if (b?.kind !== 'backup') throw Error('Needs My Game or a full backup')
  if (b.unverified?.length) throw Error('Unconfirmed upgrades')
  const before = w.digsite.before
  const p = validate({
    level: b.level,
    asc: b.asc,
    record: b.record,
    stats: b.stats,
    up: b.upgrades,
    speed: before.speedPool ? number(before.speedPool, true).value : b.speedPool,
    cards: b.cards,
    ext: b.bonuses,
  })
  const attributes = player(p)
  if (
    [before.maxStamina, w.digsite.after.maxStamina, profile.confirmed?.stamina].some(
      (x) => x != null && +x !== attributes.stamina,
    )
  )
    throw Error('Stamina differs from backup')
  if (profile.allocation && String(profile.allocation) !== String(p.stats))
    throw Error('Allocation differs from backup')
  return p
}
// The simulation clock and the field clock are distinct. Only compare rates.
// Carry banked speed through dig resets, never infer a hit count from the bank.
export function simulateRate(p, n = digs, averageRewards = true, options, engine = prepare, trace) {
  let speed = p.speed,
    seconds = 0
  const sums = Object.fromEntries(measures.map((k) => [k, 0]))
  const state = { ...p },
    run = engine(state, state.stats, averageRewards, options)
  for (let i = 0; i < n; i++) {
    state.speed = speed
    const result = run(170000 + i, undefined, trace?.collect)
    if (trace) {
      result.counts.forEach((n, k) => (trace.counts[k] += n))
      trace.seconds += result.seconds
    }
    speed = result.speed
    seconds += result.seconds
    sums.xp += result.xp
    result.frags.forEach((v, j) => {
      if (j) sums[measures[j - 1]] += v
    })
  }
  return Object.fromEntries(measures.map((k) => [k, (1000 * sums[k]) / seconds]))
}
export function metrics(rows, key = 'sim') {
  const pairs = rows.filter((r) => Number.isFinite(r[key]) && Number.isFinite(r.actual))
  const n = pairs.length
  if (!n) return null
  const observed = mean(pairs.map((r) => r.actual))
  const errors = pairs.map((r) => r[key] - r.actual)
  const mae = mean(errors.map(Math.abs))
  return {
    n,
    observed,
    predicted: mean(pairs.map((r) => r[key])),
    mae,
    wape: observed ? (100 * mae) / observed : null,
    bias: observed ? (100 * mean(errors)) / observed : null,
  }
}
// A day is a single time block. Prior training excludes the target's build
// and collapses repeat captures of the same setup to their mean.
export function forecasts(rows) {
  const past = new Map(),
    result = []
  const ordered = Map.groupBy(
    [...rows].sort((a, b) => a.date.localeCompare(b.date)),
    (r) => r.date,
  )
  for (const group of ordered.values()) {
    for (const row of group) {
      const prior = [...past.values()].filter(
        (r) => r.build !== row.build && r.asc === row.asc && r.version === row.version,
      )
      if (prior.length < 5) {
        result.push(row)
        continue
      }
      const dist = (r) =>
        Math.hypot(
          (r.level - row.level) / 10,
          (r.stamina - row.stamina) / 100,
          Math.log1p(r.sim) - Math.log1p(row.sim),
          ...r.points.map((v, i) => (v - row.points[i]) / 20),
        )
      prior.sort((a, b) => dist(a) - dist(b))
      result.push({
        ...row,
        neighbors: mean(prior.slice(0, 5).map((r) => r.actual / r.count)),
        baseline: median(prior.map((r) => r.actual / r.count)),
      })
    }
    for (const r of group) {
      const k = JSON.stringify([r.version, r.build])
      if (!past.has(k)) past.set(k, { ...r, count: 0, actual: 0 })
      const ref = past.get(k)
      ref.count++
      ref.actual += r.actual
    }
  }
  return result
}
// Two-sample Kolmogorov–Smirnov distance. Descriptive only, no p-value.
export function distance(a, b) {
  const left = [...a].sort((x, y) => x - y),
    right = [...b].sort((x, y) => x - y)
  let d = 0,
    i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    const x = Math.min(left[i] ?? Infinity, right[j] ?? Infinity)
    while (i < a.length && left[i] <= x) i++
    while (j < b.length && right[j] <= x) j++
    d = Math.max(d, Math.abs(i / a.length - j / b.length))
  }
  return d
}
export function drift(sorted) {
  const days = [...new Set(sorted.map((r) => r.date))]
  const cutoff = days[Math.floor(days.length / 2)]
  const early = sorted.filter((r) => r.date < cutoff),
    late = sorted.filter((r) => r.date >= cutoff)
  if (Math.min(early.length, late.length) < 10) return null
  const shifts = Object.entries({
    'Arch level': (r) => r.level,
    'Bank spent': (r) => r.bank,
    'Observed rate': (r) => r.actual,
    'Prediction error': (r) => r.sim - r.actual,
  }).map(([name, get]) => {
    const a = early.map(get),
      b = late.map(get)
    return { name, a: median(a), b: median(b), d: distance(a, b) }
  })
  return { cutoff, early: metrics(early), late: metrics(late), shifts }
}
export function differences(entry, rates, exact = false) {
  const rows = []
  for (const key of ['xp', ...measures.slice(0, -1)]) {
    const r = entry.rows[key]
    if (r?.delta == null || (key === 'xp' && !hasXP(entry))) continue
    if (exact && r.rateApproximate) continue
    const predicted = (rates[key] * entry.rows.bank.delta) / 1000
    if (!Number.isFinite(predicted) || predicted < 0)
      throw Error('Invalid forecast. Run the search again.')
    const actual = r.delta
    rows.push({
      key,
      predicted,
      actual,
      approximate: r.rateApproximate,
      bounds: r.rateApproximate ? displayBounds(entry.rows, key, rates[key]) : null,
      // Same sign and denominator as Model Lab bias. Zero has no relative error.
      error: actual > 0 ? (100 * (predicted - actual)) / actual : null,
    })
  }
  return rows
}

// Keep client-reported predictions distinct by release and method. Legacy
// windows have no stored forecast and can only be scored by replay.
export function predictionSource(w) {
  const f = w.forecast
  return f ? f.source + ' ' + f.version : ''
}
// Ignore invalid builds here so a reader-only submission cannot displace a
// valid replay. The caller still reports each validation error as usual.
export function replayOverlaps(records, { version, exact, source } = {}) {
  const groups = new Map()
  for (const { status, submission } of records) {
    if (status !== 'accepted') continue
    const { profile, windows } = submission
    const v = profile.version || 'Unknown'
    if (version && v !== version) continue
    for (const w of windows) {
      if (source && predictionSource(w) !== source) continue
      if (!w?.rows?.bank?.before || !w.rows.bank.after || w.rows.bank.abbreviated) continue
      if (!measures.some((k) =>
        w.rows[k]?.delta != null &&
        (k !== 'xp' || hasXP(w)) &&
        (!exact || !w.rows[k].rateApproximate)
      )) continue
      let p
      try {
        p = buildFor({ submission: { profile, windows: [w] } })
      } catch {
        continue
      }
      const key = JSON.stringify([v, { ...p, speed: 0 }])
      if (!groups.has(key)) groups.set(key, new Map())
      // The normal duplicate check handles exact retries separately.
      const group = groups.get(key)
      const capture = windowKey(w)
      if (!group.has(capture)) group.set(capture, [])
      group.get(capture).push(w)
    }
  }
  const skipped = new Set()
  for (const group of groups.values()) {
    const distinct = Array.from(group.values(), (copies) => copies[0])
    for (const w of coveredWindows(distinct))
      for (const copy of group.get(windowKey(w))) skipped.add(copy)
  }
  return skipped
}

export function evaluate(
  records,
  target,
  exact,
  version,
  progress = () => {},
  source = '',
  cache = new Map(),
) {
  const savedSource = source && source !== 'raw' && source !== 'stacked'
  const overlaps = replayOverlaps(records, { version, exact, source: savedSource ? source : '' })
  const skip = {},
    rows = [],
    windows = [],
    groups = new Map(['xp', ...measures.slice(0, -1)].map((k) => [k, []]))
  for (const entry of records) {
    if (entry.status !== 'accepted') continue
    const {
      profile,
      windows: [w],
    } = entry.submission
    const v = profile.version || 'Unknown'
    if (version && version !== v) continue
    if (savedSource && predictionSource(w) !== source) continue
    try {
      if (overlaps.has(w)) throw Error('Overlapping capture')
      const bank = w.rows.bank.delta
      if (!Number.isFinite(bank) || bank <= 0) throw Error('No measurable bank spend')
      const available = measures.filter(
        (k) => w.rows[k]?.delta != null && (k !== 'xp' || hasXP(w)),
      )
      const reason = !available.includes(target) ? 'No measurable reward' : 'Rounded counters'
      if (!available.some((k) => !exact || !w.rows[k].rateApproximate)) throw Error(reason)
      const p = buildFor(entry)
      const key = JSON.stringify([source, p])
      if (!savedSource && !cache.has(key)) {
        cache.set(key, simulateRate(p, digs, source !== 'raw', { legacyGleamXP: source === 'stacked' }))
      }
      const rates = savedSource ? w.forecast.rates : cache.get(key)
      const gains = differences(w, rates, exact)
      const info = {
        seq: entry.seq,
        date: entry.date,
        version: v,
        level: p.level,
        asc: p.asc,
        points: p.stats,
        stamina: player(p).stamina,
        bank,
      }
      windows.push({
        ...info,
        gains,
        speed: p.speed,
        rounded: !!w.rows.bank.abbreviated,
        n: savedSource ? w.forecast.n : digs,
        clock: clockCheck(gains, p.asc),
        checks: blockChecks(p),
        saved: predictionSource(w),
        readings: ['bank', ...gains.map((g) => g.key)].map((k) => [
          k,
          w.rows[k].before,
          w.rows[k].after,
        ]),
      })
      for (const g of gains) {
        const pair = {
          actual: (g.actual * 1000) / bank,
          sim: rates[g.key],
          approx: !!g.approximate,
        }
        groups.get(g.key).push(pair)
        if (g.key === target)
          rows.push({
            ...info,
            ...pair,
            build: JSON.stringify({ ...p, speed: !!p.speed, record: undefined }),
          })
      }
      if (!gains.some((g) => g.key === target)) skip[reason] = (skip[reason] || 0) + 1
    } catch (e) {
      skip[e.message] = (skip[e.message] || 0) + 1
    }
    progress()
  }
  const ordered = forecasts(rows)
  return {
    skip,
    windows: windows.sort((a, b) => b.seq - a.seq),
    rewards: [...groups].map(([key, pairs]) => ({
      key,
      n: pairs.length,
      rounded: pairs.filter((p) => p.approx).length,
      ...metrics(pairs),
    })),
    rows: ordered.map(({ build, ...rest }) => rest),
    summary: metrics(rows),
    motion: drift(ordered),
  }
}
