// Planning is a forecast on a private copy. Each leg advances every balance together.
import { rotation } from './rotation.js'
import { nextBuys, levelXP } from './costs.js'
import { caps, budget } from './player.js'
import { blockIDs } from './tables.js'
import { validate } from './profile.js'
import { optimize, measure, compare } from './search.js'

const sum = (list) => list.reduce((a, b) => a + b, 0)
const trials = 120
export function income(p, seed, n = trials, goal = { kind: 'push' }) {
  const result = measure(p, p.stats, goal, seed, n, true)
  const { score, minutes, ticks, speed, loot, floors, xpPerRun: xp } = result
  return { score, minutes, ticks, speed, loot, floors, xp }
}

// Budget a single set of attempts for all intermediate floors. Use the lower
// Wilson bound so a one-off peak cannot turn into free Block Bonker power.
export function recordAfter(record, floors, runs) {
  if (!runs || !floors.length) return record
  const n = floors.length,
    z = 1.96
  let next = record
  for (const f of new Set(floors)) {
    if (f <= next || f > 999) continue
    const p = floors.filter((x) => x >= f).length / n
    const lower =
      (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) /
      (1 + (z * z) / n)
    if (lower >= 0.05 && -Math.expm1(runs * Math.log1p(-lower)) >= 0.9) next = f
  }
  return next
}

function runsFor(need, perRun) {
  if (need <= 1e-8) return 0
  return perRun > 0 ? Math.ceil(need / perRun) : Infinity
}

export function options(p, wallet, rate) {
  return nextBuys(p).map((item) => {
    const { currency, cost } = item
    const missing = Math.max(0, cost - wallet[currency])
    const runs = runsFor(missing, rate.loot[currency])
    return { ...item, missing, runs, minutes: runs * rate.minutes, ticks: runs * rate.ticks }
  })
}

function addPoint(p, goal, seed) {
  const limit = caps(p)
  if (sum(p.stats) >= budget(p)) return null
  let pick = null
  for (let i = 0; i < 7; i++) {
    if (p.stats[i] >= limit[i]) continue
    const stats = p.stats.slice()
    stats[i]++
    const row = measure(p, stats, goal, seed, 16)
    if (!pick || row.score > pick.score || (row.score === pick.score && row.avg > pick.avg))
      pick = { ...row, index: i }
  }
  if (pick) p.stats = pick.stats
  return pick?.index ?? null
}

function afterBuy(p, item, goal, seed) {
  const next = { ...p, up: { ...p.up, [item.id]: item.rank } }
  const point = item.id === 12 ? addPoint(next, goal, seed) : null
  return { next, point }
}

function evaluate(p, items, goal, seed, pin) {
  // Compare equal seeds, then remeasure the shortlist on fresh runs.
  const eligible = items.filter((t) => Number.isFinite(t.runs))
  if (!eligible.length) return { choices: items, best: null }
  const base = measure(p, p.stats, goal, seed, 20)
  const priority = (t) => t.delta / (1 + t.runs)
  const rank = (a, b) => priority(b) - priority(a) || a.runs - b.runs || a.id - b.id
  for (const item of eligible) {
    const { next, point } = afterBuy(p, item, goal, seed + 500)
    item.point = point
    item.delta = measure(next, next.stats, goal, seed, 20).score - base.score
    item.before = base.score
  }
  eligible.sort(rank)
  // A small or negative first estimate need not be conclusive for close builds.
  const finalists = eligible.filter((t) => t.delta !== 0).slice(0, 3)
  if (pin) {
    const preferred = eligible.find((t) => t.id === pin)
    if (preferred && !finalists.includes(preferred)) finalists.push(preferred)
  }
  if (finalists.length) {
    const a = measure(p, p.stats, goal, seed + 1000, trials, true)
    for (const t of finalists) {
      const { next } = afterBuy(p, t, goal, seed + 500)
      const b = measure(next, next.stats, goal, seed + 1000, trials, true)
      const test = compare(a, b, goal.kind)
      Object.assign(t, { ...test, before: a.score, checked: true })
    }
  }
  const sorted = finalists.sort((a, b) => Number(b.better) - Number(a.better) || rank(a, b))
  const best = pin ? sorted.find((t) => t.id === pin) : sorted.find((t) => t.better)
  return {
    best,
    choices: [
      ...sorted,
      ...eligible.filter((t) => !t.checked),
      ...items.filter((t) => !Number.isFinite(t.runs)),
    ],
  }
}

function check(p, goal, mode, count, wallet, xp, pin) {
  validate(p)
  if (!['push', 'xp', 'frag', 'block', 'blend'].includes(goal?.kind)) throw Error('Choose a goal.')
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
      (p.asc < 2 && goal.index >= 21))
  )
    throw Error('Choose an unlocked block.')
  if (!['buys', 'levels'].includes(mode) || !Number.isInteger(count) || count < 1 || count > 10)
    throw Error('Choose a plan length.')
  if (
    !Array.isArray(wallet) ||
    wallet.length !== 7 ||
    !Array.from(wallet).every((x) => Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER)
  )
    throw Error('Check your balances.')
  if (!Number.isInteger(wallet[0])) throw Error('Use whole gems.')
  if (!Number.isFinite(xp) || xp < 0 || xp >= levelXP(p.level))
    throw Error('Check XP earned in this level.')
  if (pin && !nextBuys(p).some((item) => item.id === pin))
    throw Error('Choose an available upgrade.')
  if (mode === 'levels' && p.level + count > 999) throw Error('Choose a shorter level path.')
}

export function plan(
  {
    profile,
    goal = { kind: 'push' },
    baselines,
    weights,
    confidence,
    mode = 'buys',
    count = 3,
    wallet = Array(7).fill(0),
    xp = 0,
    pin = 0,
    search = false,
    seed = 27013,
  },
  notify = () => {},
) {
  const p = structuredClone(profile)
  if (mode === 'rotation') {
    check(p, { kind: 'push' }, 'levels', count, wallet, xp, 0)
    return rotation({ profile: p, count, wallet, xp, seed, baselines, weights, confidence }, notify)
  }
  check(p, goal, mode, count, wallet, xp, pin)
  const bank = wallet.slice(),
    steps = []
  let minutes = 0,
    runs = 0,
    ticks = 0,
    buys = 0,
    currentXP = xp
  const completed = () => (mode === 'buys' ? buys : p.level - profile.level)
  if (search) {
    notify({ label: 'Searching builds', done: 0, count })
    const pick = optimize({ profile: p, goal, mode: 'quick', seed })
    if (pick.better) p.stats = pick.pick.stats
  }
  const start = p.stats.slice()
  let first,
    reason = '',
    iteration = 0
  // A hard bound limits work on very rich accounts. Return an explicit partial route.
  while (completed() < count && iteration < 40) {
    const s = (seed + 500000 + 5000 * iteration++) >>> 0
    const label = 'Level ' + p.level + ' · comparing upgrades'
    notify({ label, done: completed(), count, steps: steps.length, recent: steps.slice(-3), goal })
    const rate = income(p, s, trials, goal)
    const { best, choices } = evaluate(p, options(p, bank, rate), goal, s + 200, pin)
    const toLevel =
      p.level < 999 && rate.xp > 0
        ? Math.max(1, Math.ceil((levelXP(p.level) - currentXP) / rate.xp))
        : Infinity
    if (!first) first = { choices, rate, levelRuns: toLevel, base: rate.score }
    if (pin && !best) {
      reason = 'The selected upgrade needs a currency this build cannot earn or more gems.'
      break
    }
    if (!best && mode === 'buys') {
      reason = choices.length
        ? 'No clear gain in the retest. Compare costs or choose Level path.'
        : 'All currently available upgrades are maxed.'
      break
    }
    const toBuy = best?.runs ?? Infinity
    const wait = Math.min(toLevel, toBuy)
    if (!Number.isFinite(wait)) {
      reason = 'No progress at these rates.'
      break
    }
    if (mode === 'buys' && p.level - profile.level >= 10 && toLevel < toBuy) {
      reason = 'Ten levels projected. Refresh with a newer build.'
      break
    }
    const untilEmpty = rate.speed < 0 && p.speed > 0 ? Math.ceil(p.speed / -rate.speed) : Infinity
    const n = Math.min(wait, untilEmpty)
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(runs + n)) {
      reason = 'Forecast exceeds the supported run count.'
      break
    }
    const previous = p.record,
      oldLevel = p.level,
      points = []
    runs += n
    minutes += rate.minutes * n
    ticks += rate.ticks * n
    currentXP += rate.xp * n
    for (let i = 1; i < 7; i++) bank[i] += rate.loot[i] * n
    p.speed = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(p.speed + rate.speed * n)))
    p.record = recordAfter(p.record, rate.floors, n)
    // Progress can cross a level during the same run that funds a buy.
    // Re-rank before spending at a new level, keeping the full surplus.
    let item = null
    if (n === toLevel) {
      do {
        currentXP = Math.max(0, currentXP - levelXP(p.level))
        p.level++
        const point = addPoint(p, goal, s + 3200 + p.level)
        if (point !== null) points.push(point)
      } while (p.level < 999 && currentXP >= levelXP(p.level))
    } else if (n === toBuy) {
      item = best
      if (bank[item.currency] + 1e-7 < item.cost) throw Error('Cannot fund this upgrade.')
      bank[item.currency] = Math.max(0, bank[item.currency] - item.cost)
      p.up[item.id] = item.rank
      if (item.point != null) {
        p.stats[item.point]++
        points.push(item.point)
      }
      pin = 0
      buys++
    }
    steps.push({
      item,
      minutes,
      runs,
      ticks,
      stepTicks: rate.ticks * n,
      wait: n,
      elapsed: n * rate.minutes,
      level: p.level,
      oldLevel,
      points,
      record: p.record,
      previous,
      speed: p.speed,
      stats: p.stats.slice(),
      wallet: bank.slice(),
      xp: currentXP,
    })
  }
  if (!reason && completed() < count) reason = 'Preview limit reached. Showing the first 40 steps.'
  return {
    first,
    steps,
    start,
    goal,
    minutes,
    runs,
    ticks,
    buys,
    level: p.level,
    record: p.record,
    wallet: bank,
    reason,
    seed,
  }
}
