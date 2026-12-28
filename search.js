import { prepare } from './engine.js'
import { caps, budget } from './player.js'
import { blockIDs } from './tables.js'
import { validate } from './profile.js'

export const modes = {
  quick: [56, 4, 4, 36, 9, 5, 28, 120],
  normal: [136, 7, 6, 84, 16, 8, 64, 360],
  deep: [300, 12, 10, 160, 32, 12, 120, 900],
}
const sum = (a) => a.reduce((x, y) => x + y, 0)
const distance = (a, b) => sum(a.map((v, i) => Math.abs(v - b[i]))) / 2

// Spend whole points, respecting the distinct caps of each ascension.
export function generate(p, count, rand) {
  const limits = caps(p),
    amount = Math.min(budget(p), sum(limits))
  const candidates = new Map()
  function add(s) {
    candidates.set(s.join(','), s)
  }
  const current = p.stats.slice()
  add(current)
  for (let i = 0; i < count * 12 && candidates.size < count; i++) {
    const s = limits.map(() => 0)
    const weights = limits.map(() => rand() ** 2 + 0.001)
    if (i < 7) weights[i] = 1000
    for (let n = 0; n < amount; n++) {
      let left = 0
      for (let k = 0; k < 7; k++) if (s[k] < limits[k]) left += weights[k]
      let r = rand() * left
      for (let k = 0; k < 7; k++)
        if (s[k] < limits[k] && (r -= weights[k]) <= 0) {
          s[k]++
          break
        }
    }
    add(s)
  }
  return [...candidates.values()]
}

function neighbors(leaders, p, count) {
  const list = new Map(leaders.map((s) => [s.join(','), s]))
  const limits = caps(p)
  // Interleave leaders so the first promising split cannot use up the search.
  for (const step of [1, 2, 4, 8])
    for (let offset = 1; offset <= 7; offset++)
      for (let donor = 0; donor <= 7; donor++) {
        const to = (donor + offset) % 7
        for (const stats of leaders) {
          if (list.size >= count) return [...list.values()]
          if (to === donor || stats[to] + step > limits[to]) continue
          if ((donor === 7 ? budget(p) - sum(stats) : stats[donor]) < step) continue
          const v = stats.slice()
          if (donor < 7) v[donor] -= step
          v[to] += step
          list.set(v.join(','), v)
        }
      }
  return [...list.values()]
}

export function measure(p, stats, goal, seed, n, retain = false) {
  const run = prepare(p, stats),
    units = [],
    times = []
  let total = 0,
    seconds = 0,
    floors = 0,
    peak = 0,
    xp = 0
  for (let i = 0; i < n; i++) {
    const r = run((seed + i) >>> 0)
    const value =
      goal.kind === 'push'
        ? Number(r.floor >= goal.floor)
        : goal.kind === 'xp'
          ? r.xp
          : goal.kind === 'frag'
            ? r.frags[goal.index]
            : r.counts[goal.index]
    if (!Number.isFinite(value)) throw Error('Choose a valid farming target.')
    if (retain) {
      units.push(value)
      times.push(r.seconds / 60)
    }
    total += value
    seconds += r.seconds
    floors += r.floor
    xp += r.xp
    peak = Math.max(peak, r.floor)
  }
  const score = goal.kind === 'push' ? total / n : (60 * total) / seconds
  return {
    stats,
    score,
    avg: floors / n,
    peak,
    xp: (60 * xp) / seconds,
    minutes: seconds / (60 * n),
    n,
    units,
    times,
  }
}

// Paired differences for hit rates, or linearized ratios of totals for farming.
// Only the winner and the current build see these fresh seeds.
export function compare(current, pick, kind) {
  const n = pick.n,
    delta = pick.score - current.score
  function residual(x, i) {
    return kind === 'push' ? x.units[i] - x.score : (x.units[i] - x.score * x.times[i]) / x.minutes
  }
  let ss = 0
  for (let i = 0; i < n; i++) ss += (residual(pick, i) - residual(current, i)) ** 2
  const margin = 1.96 * Math.sqrt(ss / (n * (n - 1)))
  const enough = kind === 'push' ? Math.round(delta * n) >= 5 : pick.units.filter(Boolean).length >= 5
  return { delta, margin, better: delta > margin && enough }
}
export function optimize({ profile: p, goal, mode, seed }, notify = () => {}) {
  validate(p)
  if (!['push', 'xp', 'frag', 'block'].includes(goal.kind) || !Object.hasOwn(modes, mode))
    throw Error('Invalid search')
  if (goal.kind === 'push' && (!Number.isInteger(goal.floor) || goal.floor < 1 || goal.floor > 999))
    throw Error('Choose floor 1–999.')
  if (
    goal.kind === 'frag' &&
    (!Number.isInteger(goal.index) || goal.index < 1 || goal.index > (p.asc ? 6 : 5))
  )
    throw Error('Choose a fragment.')
  if (
    goal.kind === 'block' &&
    (!Number.isInteger(goal.index) ||
      !blockIDs[goal.index] ||
      (!p.asc && goal.index % 7 === 6) ||
      (p.asc !== 2 && goal.index >= 21))
  )
    throw Error('Choose an unlocked tier.')
  const [size, n1, k, local, n2, finalists, n3, n4] = modes[mode]
  let x = seed >>> 0
  const random = () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296
  const initial = generate(p, size, random)
  const ids = new Map(),
    index = (s) => {
      const key = s.join(',')
      if (!ids.has(key)) ids.set(key, ids.size)
      return ids.get(key)
    }
  let runs = 0
  const rank = (a, b) => b.score - a.score || b.avg - a.avg
  function evaluate(group, stage, n, holdout = false) {
    const active = group.map(index),
      rows = []
    const send = () => {
      const scores = rows.slice().sort(rank)
      notify({
        stage,
        runs,
        active,
        done: rows.length,
        count: ids.size,
        leader: scores[0],
        top: scores.slice(0, 5).map((r) => index(r.stats)),
      })
    }
    send()
    for (const stats of group) {
      const r = measure(p, stats, goal, (seed + stage * 100000) >>> 0, n, holdout)
      rows.push(r)
      runs += n
      if (
        rows.length % Math.max(1, Math.floor(group.length / 18)) === 0 ||
        rows.length === group.length
      )
        send()
    }
    return rows
  }
  const wide = evaluate(initial, 0, n1).sort(rank)
  const leaders = []
  for (const gap of [3, 1, 0.5])
    for (const r of wide)
      if (leaders.length < k && leaders.every((s) => distance(r.stats, s) >= gap))
        leaders.push(r.stats)
  if (!leaders.some((s) => distance(s, p.stats) === 0)) leaders.push(p.stats)
  const nearby = neighbors(leaders, p, local)
  const fine = evaluate(nearby, 1, n2).sort(rank)
  const best = fine.slice(0, finalists).map((r) => r.stats)
  if (!best.some((s) => distance(p.stats, s) === 0)) best.push(p.stats)
  const shortlist = evaluate(best, 2, n3).sort(rank)
  const [current, pick] = evaluate([p.stats, shortlist[0].stats], 3, n4, true)
  const diff = compare(current, pick, goal.kind)
  for (const r of [current, pick]) {
    delete r.units
    delete r.times
  }
  return { current, pick, ...diff, runs, count: ids.size, shortlist, seed, goal, mode }
}
