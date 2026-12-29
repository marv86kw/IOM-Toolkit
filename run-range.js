// A player's next run can vary even if the mean has converged. Sample real
// reward rolls and preserve clusters of neighboring digs, including cooldowns.
// All time and reward columns in a window use the same simulated path.
import { prepare } from './engine.js'
import { Rolls } from './random.js'
import { measures } from './pilot-data.js'
import { interval } from './diagnostics.js'

const kinds = measures.slice(0, -1)
const keys = ['xp', 'fragments', ...kinds]
const bins = 128
const cols = keys.length
const blocks = 64
const trials = 400

function digTrace(state, run, seed) {
  const events = []
  const d = run(seed, undefined, (t, id, xp, frag) => {
    events.push(t, id % 7, xp, frag)
  })
  state.speed = d.speed
  // A small prefix table per dig keeps memory bounded on phones. A boundary
  // inside a dig is located to its nearest 1/128th, never a whole extra dig.
  const prefix = new Float64Array((bins + 1) * cols)
  for (let i = 0; i < events.length; i += 4) {
    const off = Math.min(bins, Math.ceil((events[i] / d.seconds) * bins)) * cols
    const kind = events[i + 1]
    prefix[off] += events[i + 2]
    if (kind) {
      prefix[off + 1] += events[i + 3]
      prefix[off + 1 + kind] += events[i + 3]
    }
  }
  for (let j = cols; j < prefix.length; j++) prefix[j] += prefix[j - cols]
  return { seconds: d.seconds, prefix }
}

export function runRanges(profile, bank) {
  // Long or tiny windows cannot be resolved reliably from a small local pool.
  if (!(bank.delta >= 1000 && bank.delta <= 250000)) return null
  const state = { ...profile },
    run = prepare(state)
  const rng = new Rolls(902817)
  const batches = Array.from({ length: blocks }, (_, i) =>
    Array.from({ length: 4 }, (_, j) => digTrace(state, run, 510000 + i * 4 + j)),
  )
  const durations = batches.map((b) => b.reduce((s, d) => s + d.seconds, 0))
  const total = durations.reduce((s, v) => s + v, 0)
  const bounds = interval(bank, true)
  if (!bounds || bounds[0] <= 0 || bounds[1] > total * 2) return null
  // Start uniformly in simulated time. Draw four adjacent digs at a time.
  // Use the same starts and paths for both possible bank lengths.
  const draws = keys.map(() => [[], []])
  for (let k = 0; k < trials; k++) {
    let offset = rng.next() * total,
      index = 0
    while (index < blocks - 1 && offset >= durations[index]) offset -= durations[index++]
    const values = [new Float64Array(cols), new Float64Array(cols)]
    let elapsed = -offset
    while (elapsed < bounds[1]) {
      for (const { seconds, prefix } of batches[index]) {
        if (elapsed + seconds > 0) {
          const start = Math.max(0, Math.round((-elapsed / seconds) * bins)) * cols
          for (let s = 0; s < 2; s++) {
            if (elapsed >= bounds[s]) continue
            const end = Math.min(bins, Math.round(((bounds[s] - elapsed) / seconds) * bins)) * cols
            for (let j = 0; j < cols; j++) values[s][j] += prefix[end + j] - prefix[start + j]
          }
        }
        elapsed += seconds
      }
      index = Math.floor(rng.next() * blocks)
    }
    for (let j = 0; j < cols; j++) for (let s = 0; s < 2; s++) draws[j][s].push(values[s][j])
  }
  const cut = Math.floor(trials * 0.075)
  // A rounded duration has a range for the shortest plausible burn and
  // another for the longest. Only their overlap is confidently "Within".
  const bands = {},
    overlap = {}
  for (const [i, key] of keys.entries()) {
    const [short, long] = draws[i].map((values) => values.sort((a, b) => a - b))
    bands[key] = [short[cut], long[trials - cut - 1]]
    overlap[key] = [long[cut], short[trials - cut - 1]]
  }
  return { ...bands, overlap }
}

// Account for the uncertainty of both endpoints before calling a result high
// or low. Missing balances never imply zero, including unresolvable K/M changes.
export function compareGains(rows, entry, asc, bands) {
  const visible = kinds.slice(0, asc ? 6 : 5)
  const byKey = new Map(rows.map((r) => [r.key, r]))
  const included = visible.map((k) => byKey.get(k))
  const result = rows.filter((r) => r.key === 'xp' || visible.includes(r.key))
  if (included.every(Boolean)) {
    const sum = (k) => included.reduce((s, r) => s + r[k], 0)
    const actual = sum('actual'),
      predicted = sum('predicted')
    result.splice(Number(byKey.has('xp')), 0, {
      key: 'fragments',
      actual,
      predicted,
      error: actual > 0 ? (predicted / actual - 1) * 100 : null,
      approximate: included.some((r) => r.approximate),
    })
  }
  return result.map((r) => {
    const band = bands?.[r.key]
    if (!band) return r
    const obs = (r.key === 'fragments' ? visible : [r.key]).map((k) => interval(entry.rows[k]))
    if (obs.some((v) => !v)) return r
    const [lo, hi] = [0, 1].map((i) => obs.reduce((s, v) => s + v[i], 0))
    const inner = bands.overlap?.[r.key] ?? band
    const status =
      hi < band[0]
        ? 'Below'
        : lo > band[1]
          ? 'Above'
          : lo >= inner[0] && hi <= inner[1]
            ? 'Within'
            : 'Unclear'
    return { ...r, band, status }
  })
}
