// Read-only paired backtests. No submission or stored forecast is ever modified.
import { buildFor, differences, replayOverlaps } from './accuracy.js'
import { measures, labels } from './pilot-data.js'
import { windowKey } from './submission.js'
import { player } from './player.js'
import { prepare as prior } from './engine-051.js'
import { prepare as previous } from './engine-061.js'
import { prepare as current } from './engine-062.js'

export const models = {
  old: { name: 'v0.5.1', rule: 'Gleaming XP · rolled', engine: prior, mean: false },
  oldMean: { name: 'v0.5.1 averaged', rule: 'Gleaming XP · averaged', engine: prior, mean: true },
  raw: { name: 'v0.6.0 rolled', rule: 'Regular XP · rolled', engine: previous, mean: false },
  now: { name: 'v0.6.0 / 0.6.1', rule: 'Regular XP · averaged', engine: previous, mean: true },
  taps: {
    name: 'Crosshairs only',
    rule: 'v0.6.2 with cooldown resets',
    engine: (p, stats, avg) => current(p, stats, avg, { carryCooldowns: false }),
    mean: true,
  },
  live: { name: 'v0.6.2', rule: 'Crosshairs + cooldowns · averaged', engine: current, mean: true },
}
export const keys = ['xp', 'fragments', 'ratio', ...measures.slice(0, -1)]
export const names = { ...labels, xp: 'XP', fragments: 'All fragments', ratio: 'XP / fragment' }
const sum = (a, fn) => a.reduce((s, v) => s + fn(v), 0)
const error = (p, a) => (a > 0 ? 100 * (p / a - 1) : null)
export const methods = Object.keys(models)
// Keep adjacent seed batches together, including their starting speed.
// Batch SD describes sensitivity to rolls, not a confidence interval for a player.
export function spread(batch) {
  const summary = {}
  for (const id of methods) {
    const rows = batch[id].map((v) => {
      const fragments = sum(measures.slice(0, -1), (k) => v[k])
      return { ...v, fragments, ratio: fragments ? v.xp / fragments : null }
    })
    summary[id] = Object.fromEntries(
      keys.map((key) => {
        const vals = rows.map((v) => v[key])
        if (vals.length < 2 || !vals.every(Number.isFinite)) return [key, null]
        const avg = sum(vals, (v) => v) / vals.length
        return [key, Math.sqrt(sum(vals, (v) => (v - avg) ** 2) / (vals.length - 1))]
      }),
    )
  }
  return summary
}
export function replay(p, n, seed, progress = () => {}) {
  if (
    !Number.isSafeInteger(n) ||
    n < 1 ||
    n > 32768 ||
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed + n > 2 ** 32
  )
    throw Error('Invalid replay settings')
  const cases = methods.map((id) => {
    const m = models[id],
      state = structuredClone(p)
    return {
      id,
      state,
      run: m.engine(state, state.stats, m.mean),
      seconds: 0,
      prevTime: 0,
      prev: {},
      batch: [],
      totals: Object.fromEntries(measures.map((k) => [k, 0])),
    }
  })
  const width = n >= 128 && n % 32 === 0 ? n / 32 : 0
  for (let i = 0; i < n; i++) {
    for (const c of cases) {
      const d = c.run(seed + i)
      c.state.speed = d.speed
      c.seconds += d.seconds
      c.totals.xp += d.xp
      d.frags.forEach((v, j) => {
        if (j) c.totals[measures[j - 1]] += v
      })
      if (width && (i + 1) % width === 0) {
        c.batch.push(
          Object.fromEntries(
            measures.map((k) => [
              k,
              ((c.totals[k] - (c.prev[k] || 0)) * 1000) / (c.seconds - c.prevTime),
            ]),
          ),
        )
        c.prevTime = c.seconds
        c.prev = { ...c.totals }
      }
    }
    if (i % 32 === 31 || i + 1 === n) progress(i + 1)
  }
  const rates = Object.fromEntries(
    cases.map((c) => [
      c.id,
      Object.fromEntries(measures.map((k) => [k, (1000 * c.totals[k]) / c.seconds])),
    ]),
  )
  if (width) rates.spread = spread(Object.fromEntries(cases.map((c) => [c.id, c.batch])))
  return rates
}
function assess(w, rates, p, exact) {
  const gains = differences(w, rates, exact)
  const fields = Object.fromEntries(gains.map((g) => [g.key, g]))
  const fragKeys = measures.slice(0, p.asc ? 6 : 5)
  if (fragKeys.every((k) => fields[k])) {
    const total = (key) => sum(fragKeys, (k) => fields[k][key])
    const actual = total('actual'),
      predicted = total('predicted')
    const approximate = fragKeys.some((k) => fields[k].approximate)
    fields.fragments = { actual, predicted, approximate, error: error(predicted, actual) }
    if (fields.xp && actual > 0 && predicted > 0) {
      const a = fields.xp.actual / actual,
        b = fields.xp.predicted / predicted
      fields.ratio = {
        actual: a,
        predicted: b,
        error: error(b, a),
        approximate: approximate || fields.xp.approximate,
      }
    }
  }
  return fields
}
// ratesFor also supports comparing archived, independently reproduced model outputs.
export function runExperiment(
  records,
  { n = 128, seed = 170000, exact = false, version = '' } = {},
  progress = () => {},
  ratesFor = replay,
) {
  const windows = [],
    skipped = {},
    cache = new Map(),
    seen = new Set(),
    builds = new Map()
  const overlaps = replayOverlaps(records, { version, exact })
  let considered = 0
  for (const e of records) {
    if (e.status !== 'accepted') continue
    const { profile, windows: entries } = e.submission
    const v = profile.version || 'Unknown'
    if (version && version !== v) continue
    for (const [index, w] of entries.entries()) {
      considered++
      try {
        if (overlaps.has(w)) throw Error('Overlapping capture')
        const bank = w.rows.bank.delta
        if (!Number.isFinite(bank) || bank <= 0) throw Error('No measurable bank spend')
        if (!measures.some((k) => w.rows[k]?.delta != null && (k !== 'xp' || w.levelUnchanged)))
          throw Error('Missing gains')
        if (
          exact &&
          (w.rows.bank.abbreviated ||
            !measures.some(
              (k) =>
                w.rows[k]?.delta != null &&
                !w.rows[k].rateApproximate &&
                (k !== 'xp' || w.levelUnchanged),
            ))
        )
          throw Error('Rounded counters')
        const p = buildFor({ submission: { profile, windows: [w] } })
        const key = JSON.stringify(p),
          build = JSON.stringify({ ...p, speed: 0 })
        const duplicateKey = JSON.stringify([
          build,
          v,
          w.rows.bank.before != null ? windowKey(w) : [e.seq, index],
        ])
        if (seen.has(duplicateKey)) throw Error('Duplicate counters')
        if (!cache.has(key))
          cache.set(
            key,
            ratesFor(p, n, seed, (done) =>
              progress({ done, index: considered, total: records.length }),
            ),
          )
        const rates = cache.get(key)
        const results = Object.fromEntries(methods.map((k) => [k, assess(w, rates[k], p, exact)]))
        seen.add(duplicateKey)
        if (!builds.has(build)) builds.set(build, builds.size + 1)
        const a = player(p)
        windows.push({
          id: String(e.seq) + (entries.length > 1 ? '.' + (index + 1) : ''),
          bank,
          rounded: !!w.rows.bank.abbreviated,
          level: p.level,
          build: builds.get(build),
          rank: p.up[46] || 0,
          version: v,
          chance: a.gleam,
          multi: a.gleamMult,
          spread: rates.spread,
          results,
        })
      } catch (err) {
        const why = err.message || 'Cannot replay build'
        skipped[why] = (skipped[why] || 0) + 1
      }
    }
  }
  return { n, seed, exact, version, windows, skipped, considered, builds: builds.size }
}
export function compare(windows, key, a = 'old', b = 'now') {
  const rows = windows.filter((w) =>
    [a, b].every(
      (m) =>
        Number.isFinite(w.results[m]?.[key]?.predicted) &&
        Number.isFinite(w.results[m][key].actual),
    ),
  )
  if (!rows.length) return null
  const f = (w, m) => w.results[m][key]
  const bank = sum(rows, (w) => w.bank)
  // Ratios are reported as a ratio of sums. Errors for individual runs use the run's own denominator.
  function aggregate(m, field) {
    if (key === 'ratio')
      return (
        sum(rows, (w) => w.results[m].xp[field]) / sum(rows, (w) => w.results[m].fragments[field])
      )
    return sum(rows, (w) => f(w, m)[field])
  }
  const actual = aggregate(a, 'actual')
  function score(m) {
    const predicted = aggregate(m, 'predicted')
    const err = (w) => f(w, m).predicted - f(w, m).actual
    const abs = sum(rows, (w) => Math.abs(err(w)))
    const denom = sum(rows, (w) => f(w, m).actual)
    const rate = (w) => err(w) * (key === 'ratio' ? 1 : 1000 / w.bank)
    return {
      predicted,
      bias: error(predicted, actual),
      wape: denom > 0 ? (100 * abs) / denom : null,
      mae: sum(rows, (w) => Math.abs(rate(w))) / rows.length,
      rmse: Math.sqrt(sum(rows, (w) => rate(w) ** 2) / rows.length),
    }
  }
  const first = score(a),
    second = score(b)
  const delta = first.wape == null ? null : first.wape - second.wape
  let wins = 0,
    ties = 0
  for (const w of rows) {
    const gap =
      Math.abs(f(w, a).predicted - f(w, a).actual) - Math.abs(f(w, b).predicted - f(w, b).actual)
    if (Math.abs(gap) < 1e-8) ties++
    else if (gap > 0) wins++
  }
  return {
    rows,
    bank,
    actual,
    first,
    second,
    delta,
    wins,
    ties,
    rounded: rows.filter((w) => f(w, a).approximate).length,
  }
}
