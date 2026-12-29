// Compact summaries of the optimizer's fresh verification digs. No per-dig
// history, images or game exports are stored with a baseline.
import { budget, caps } from './player.js'
import { defaults } from './scoring.js'

export const confidenceLevels = {
  75: 1.15035,
  80: 1.28155,
  85: 1.43953,
  90: 1.64485,
  95: 1.95996,
  99: 2.57583,
}

export function summarize(row, kind) {
  const { stats, n, avg, peak, ticks, loot, xpPerRun, speed, score, units, times, floors } = row
  const counts = new Map()
  let ss = 0,
    positive = 0
  for (let i = 0; i < n; i++) {
    counts.set(floors[i], 1 + (counts.get(floors[i]) || 0))
    if (units[i] > 0) positive++
    // Ratio of total rewards to total exposure, including zero-reward digs.
    const residual =
      kind === 'push' ? floors[i] - avg : (units[i] - score * times[i]) / row.exposure
    ss += residual * residual
  }
  return {
    stats: stats.slice(),
    n,
    avg,
    peak,
    ticks,
    loot: loot.slice(),
    xp: xpPerRun,
    speed,
    score,
    positive,
    se: Math.sqrt(ss / (n * (n - 1))),
    floors: [...counts].sort((a, b) => b[0] - a[0]),
  }
}

export function interval(row, confidence) {
  if (row.positive < 5) return null
  const d = confidenceLevels[confidence] * row.se
  return [Math.max(0, row.score - d), row.score + d]
}

export function baselineOf(result, p) {
  const { goal, mode, seed } = result
  const role =
    goal.kind === 'push'
      ? 'push'
      : goal.kind === 'frag' && goal.index === 0 && goal.basis === 'ticks'
        ? 'farm'
        : null
  if (!role) return null
  const winner = result.better ? result.pick : result.current
  return {
    key: profileKey(p),
    role,
    mode,
    seed,
    weights: role === 'farm' ? (goal.weights ?? defaults.weights) : null,
    rate: winner.summary,
  }
}

// Changing the active split does not change what another legal split earns.
// Record, pool, ranks, cards, unlocked bonuses and level all invalidate rates.
export function profileKey({ level, asc, record, speed, up, cards, ext }) {
  const sorted = (obj) => Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(['combat-062', level, asc, record, speed, sorted(up), sorted(cards), sorted(ext)])
}
export function matches(p, role, entry, weights) {
  const r = entry?.rate
  if (
    !r ||
    entry.key !== profileKey(p) ||
    entry.role !== role ||
    !['normal', 'quick', 'deep'].includes(entry.mode) ||
    !Number.isInteger(entry.seed) ||
    (role === 'farm' && JSON.stringify(weights) !== JSON.stringify(entry.weights))
  )
    return false
  const limit = caps(p)
  return (
    Array.isArray(r.stats) &&
    r.stats.length === 7 &&
    r.stats.every((v, i) => Number.isInteger(v) && v >= 0 && v <= limit[i]) &&
    r.stats.reduce((a, b) => a + b, 0) <= budget(p) &&
    Array.isArray(r.loot) &&
    r.loot.length === 7 &&
    r.loot.every((x) => Number.isFinite(x) && x >= 0) &&
    [r.avg, r.peak, r.xp, r.score, r.se, r.positive].every((x) => Number.isFinite(x) && x >= 0) &&
    Number.isFinite(r.speed) &&
    Number.isFinite(r.ticks) &&
    r.ticks > 0 &&
    Number.isInteger(r.n) &&
    r.n >= 100 &&
    r.n <= 20000 &&
    Array.isArray(r.floors) &&
    r.floors.every(
      (a, i) =>
        Array.isArray(a) &&
        a.length === 2 &&
        a.every((v) => Number.isInteger(v) && v > 0) &&
        a[0] <= 1000 &&
        (!i || a[0] < r.floors[i - 1][0]),
    ) &&
    r.floors.reduce((total, [, n]) => total + n, 0) === r.n
  )
}

const storage = 'iom-tools:baselines:v2'
let memory
function read(p) {
  let data = memory
  try {
    data ??= JSON.parse(localStorage.getItem(storage))
  } catch {}
  const key = profileKey(p)
  return data?.key === key ? data : { key }
}
export function loadBaselines(p, weights) {
  const saved = read(p),
    out = {}
  for (const role of ['farm', 'push'])
    if (matches(p, role, saved[role], weights)) out[role] = saved[role]
  return out
}
export function saveBaseline(p, entry) {
  if (!entry || !matches(p, entry.role, entry, entry.weights)) return
  memory = { ...read(p), [entry.role]: entry }
  try {
    localStorage.setItem(storage, JSON.stringify(memory))
  } catch {}
}
