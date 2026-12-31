import { stageRecorder } from './stage-odds.js'
import { summarize } from './baselines.js'
import { blendRate, objective, samples, modes } from './scoring.js'
import { prepare } from './engine.js'
import { caps, budget } from './player.js'
import { blockIDs } from './tables.js'
import { validate } from './profile.js'

export { modes }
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

export function neighbors(leaders, p, count, steps = [1, 2, 4, 8]) {
  const list = new Map(leaders.map((s) => [s.join(','), s]))
  const limits = caps(p)
  // Interleave leaders so the first promising split cannot use up the search.
  for (const step of steps)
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

export function measure(p, stats, goal, seed, n, retain = false, advance, trackStages = false) {
  const recorder = trackStages ? stageRecorder(n) : null
  const run = prepare(p, stats, true),
    reward = objective(goal, p.asc)
  const mixed = goal.kind === 'blend' && goal.xpShare > 0 && goal.xpShare < 100
  const xpDigs = mixed && retain ? [] : null
  let paid = 0
  const units = [],
    times = [],
    floors = [],
    loot = Array(7).fill(0)
  let total = 0,
    seconds = 0,
    ticks = 0,
    floorSum = 0,
    peak = 0,
    min = Infinity,
    xp = 0,
    speed = 0,
    broken = 0,
    wins = 0
  const cadence = Math.max(8, Math.ceil(n / 100))
  for (let i = 0; i < n; i++) {
    const r = run((seed + i) >>> 0, recorder?.enter),
      value = reward(r)
    if (!Number.isFinite(value)) throw Error('Choose a valid farming target.')
    recorder?.finish(r.ticks)
    if (retain) {
      xpDigs?.push(r.xp)
      units.push(value)
      times.push(goal.basis === 'ticks' ? r.ticks / 1000 : r.seconds / 60)
      floors.push(r.floor)
    }
    if (mixed && value > 0) paid++
    total += value
    seconds += r.seconds
    ticks += r.ticks
    floorSum += r.floor
    xp += r.xp
    speed += r.speed - p.speed
    for (let k = 1; k < 7; k++) loot[k] += r.frags[k]
    for (const count of r.counts) broken += count
    wins += Number(r.floor > p.record)
    peak = Math.max(peak, r.floor)
    min = Math.min(min, r.floor)
    if (advance && i + 1 < n && (i + 1) % cadence === 0) advance(i + 1, ticks)
  }
  const perTicks = goal.basis === 'ticks'
  let score =
    goal.kind === 'push' ? floorSum / n : perTicks ? (1000 * total) / ticks : (60 * total) / seconds
  if (mixed) {
    const xpRate = perTicks ? (1000 * xp) / ticks : (60 * xp) / seconds
    score = blendRate(xpRate, score, goal.xpShare)
    // Linearize both pooled rates together. This preserves their covariance
    // and the shared time denominator for compare() on paired fresh digs.
    if (retain) {
      const a = goal.xpShare / 100
      const scale = score * (perTicks ? ticks / 1000 : seconds / 60)
      for (let i = 0; i < n; i++)
        units[i] = score ? scale * (a * (xpDigs[i] / xp) + (1 - a) * (units[i] / total)) : 0
    }
  }
  return {
    ...(mixed ? { paid } : {}),
    ...(recorder ? { stageOdds: recorder.forecast(floors, p.record) } : {}),
    stats,
    score,
    avg: floorSum / n,
    peak,
    min,
    wins,
    xp: (60 * xp) / seconds,
    xpPerRun: xp / n,
    minutes: seconds / (60 * n),
    ticks: ticks / n,
    totalTicks: ticks,
    exposure: perTicks ? ticks / (1000 * n) : seconds / (60 * n),
    loot: loot.map((x) => x / n),
    speed: speed / n,
    broken: broken / n,
    n,
    units,
    times,
    floors,
  }
}

// Paired differences in floor reached, or linearized ratios of totals for farming.
// The last pass pairs each finalist with the current build on fresh seeds.
export function compare(current, pick, kind, z = 1.96) {
  const n = pick.n,
    delta = pick.score - current.score
  function residual(x, i) {
    return kind === 'push'
      ? x.units[i] - x.score
      : (x.units[i] - x.score * x.times[i]) / (x.exposure ?? x.minutes)
  }
  let ss = 0
  for (let i = 0; i < n; i++) ss += (residual(pick, i) - residual(current, i)) ** 2
  const margin = z * Math.sqrt(ss / (n * (n - 1)))
  const enough =
    kind === 'push'
      ? pick.units.filter((floor, i) => floor > current.units[i]).length >= 5
      : pick.units.filter(Boolean).length >= 5
  const supported = kind !== 'blend' || pick.paid === undefined ||
    (pick.paid >= 5 && (current.paid >= 5 || current.paid === 0))
  return { delta, margin, better: delta > margin && enough && supported }
}
export function optimize({ profile: p, goal, mode, seed = 27013, iterations }, notify = () => {}) {
  validate(p)
  if (!['push', 'xp', 'frag', 'block', 'blend'].includes(goal.kind) || !Object.hasOwn(modes, mode))
    throw Error('Invalid search')
  if (
    goal.kind === 'frag' &&
    (!Number.isInteger(goal.index) || goal.index < 0 || goal.index > (p.asc ? 6 : 5))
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
  const [size, , k, local, , finalists] = modes[mode]
  const [n1, n2, n3, n4] =
    iterations === undefined ? [1, 4, 6, 7].map((i) => modes[mode][i]) : samples(mode, iterations)
  let x = seed >>> 0
  const random = () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296
  // Reserve space for nearby changes to the saved build. Random draws alone
  // often miss a one-point improvement even with a large verification budget.
  const initial = neighbors([p.stats], p, Math.floor(size / 3), [1, 2])
  const seen = new Set(initial.map((v) => v.join(',')))
  for (const split of generate(p, size, random)) {
    if (initial.length === size) break
    if (!seen.has(split.join(','))) initial.push(split)
  }
  const ids = new Map(),
    index = (s) => {
      const key = s.join(',')
      if (!ids.has(key)) ids.set(key, ids.size)
      return ids.get(key)
    }
  let runs = 0,
    ticks = 0
  const rank = (a, b) => b.score - a.score || b.avg - a.avg
  function evaluate(group, stage, n, holdout = false) {
    const active = group.map(index),
      rows = []
    const send = (partial = 0, hitCount = 0) => {
      const scores = rows.slice().sort(rank)
      notify({
        stage,
        runs: runs + partial,
        ticks: ticks + hitCount,
        perBuild: n,
        stageRuns: rows.length * n + partial,
        active,
        done: rows.length,
        count: ids.size,
        leader: scores[0] && { ...scores[0], units: [], times: [], floors: [] },
        top: scores.slice(0, 5).map((r) => index(r.stats)),
      })
    }
    send()
    for (const stats of group) {
      const r = measure(
        p,
        stats,
        goal,
        (seed + stage * 100000) >>> 0,
        n,
        holdout,
        holdout || n >= 500 ? send : null,
        holdout && goal.kind === 'push',
      )
      rows.push(r)
      runs += n
      ticks += r.totalTicks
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
  // Prioritize one-point moves from the leader before mixing alternatives.
  // Preserve strong near-ties that a diversity filter alone would remove.
  const core = neighbors([wide[0].stats], p, Math.floor(local / 2), [1])
  const nearby = Array.from(
    new Map(
      [
        ...leaders,
        ...wide.slice(0, k).map((r) => r.stats),
        ...core,
        ...neighbors(leaders, p, local),
      ].map((v) => [v.join(','), v]),
    ).values(),
  ).slice(0, local)
  const fine = evaluate(nearby, 1, n2).sort(rank)
  const best = fine.slice(0, finalists).map((r) => r.stats)
  if (!best.some((s) => distance(p.stats, s) === 0)) best.push(p.stats)
  const shortlist = evaluate(best, 2, n3).sort(rank)
  // Independent verification on common seeds, correcting the two tests
  // against current with Bonferroni. Do not spend a trial on a duplicate.
  const candidates = shortlist.filter((r) => distance(p.stats, r.stats) > 0).slice(0, 2)
  const [current, ...checks] = evaluate([p.stats, ...candidates.map((r) => r.stats)], 3, n4, true)
  const z = checks.length === 2 ? 2.241403 : 1.96
  const compared = checks
    .sort(rank)
    .map((row) => ({ row, test: compare(current, row, goal.kind, z) }))
  const bestVerified = compared.find((t) => t.test.better)
  const pick =
    bestVerified?.row ?? (checks[0]?.score > current.score ? checks[0] : structuredClone(current))
  const diff = bestVerified?.test ?? compare(current, pick, goal.kind, z)
  const tied = checks.length === 2 && !compare(checks[1], checks[0], goal.kind).better
  const verified = checks.length
  for (const r of [current, pick]) {
    if (
      goal.kind === 'push' ||
      (goal.kind === 'frag' && goal.index === 0 && goal.basis === 'ticks')
    )
      r.summary = summarize(r, goal.kind)
    delete r.units
    delete r.times
    delete r.floors
  }
  return {
    current,
    pick,
    ...diff,
    tied,
    verified,
    runs,
    ticks,
    count: ids.size,
    shortlist,
    seed,
    goal,
    mode,
  }
}
