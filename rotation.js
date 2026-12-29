// Forecast on a copy. The two loadouts share progress and never share an
// allocation array. Every nonzero stretch charges whole digs to exactly one.
import { optimize, measure, compare } from './search.js'
import { levelXP, nextBuys } from './costs.js'
import { budget, caps } from './player.js'
import { target, defaults, checkWeights } from './scoring.js'
import { matches, baselineOf, confidenceLevels, summarize, interval } from './baselines.js'

const sum = (a) => a.reduce((v, x) => v + x, 0)
const roles = ['farm', 'push']
const trials = 96
const digs = (need, rate) => (need <= 0 ? 0 : rate > 0 ? Math.ceil(need / rate) : Infinity)

export function chance(hits, n, confidence) {
  const z = confidenceLevels[confidence],
    p = hits / n,
    z2 = z * z
  const mid = p + z2 / (2 * n),
    radius = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)
  return [Math.max(0, (mid - radius) / (1 + z2 / n)), Math.min(1, (mid + radius) / (1 + z2 / n))]
}

// Wilson lower endpoint for each cumulative floor event. Charge enough attempts
// to reach the chosen probability at least once. Rare single peaks earn no credit.
export function reach(rate, record, limit, confidence) {
  let hits = 0
  if (limit > 0)
    for (const [floor, count] of rate.floors) {
      hits += count
      if (floor <= record) break
      if (hits < 5) continue
      const [low] = chance(hits, rate.n, confidence)
      const runs = Math.max(1, Math.ceil(Math.log1p(-confidence / 100) / Math.log1p(-low)))
      if (runs <= limit) return { floor: Math.min(999, floor), runs }
    }
  return { floor: record, runs: 0 }
}

// Empirical central prediction interval for the maximum over a fixed
// number of independent digs. P(max <= floor) = P(dig <= floor)^attempts.
export function peakBand(rate, attempts, confidence) {
  if (!attempts) return null
  function quantile(q) {
    const threshold = rate.n * Math.pow(q, 1 / attempts)
    let count = 0
    for (let i = rate.floors.length - 1; i >= 0; i--) {
      count += rate.floors[i][1]
      if (count >= threshold) return rate.floors[i][0]
    }
    return rate.peak
  }
  const tail = (100 - confidence) / 200
  return [quantile(tail), quantile(1 - tail)]
}

// A point from a level or Stat Points rank is available in both builds.
// Compare all legal destinations on the same seeds, then retest the top two.
function allocate(p, split, goal, seed) {
  const limits = caps(p),
    stats = split.slice(),
    added = []
  const score = (a, b) => b.score - a.score || b.avg - a.avg
  while (sum(stats) < budget(p)) {
    const variants = []
    for (const [i, cap] of limits.entries()) {
      if (stats[i] >= cap) continue
      const v = stats.slice()
      v[i]++
      variants.push({ ...measure(p, v, goal, seed, 8), i })
    }
    if (!variants.length) break
    const [best] = variants
      .sort(score)
      .slice(0, 2)
      .map(({ stats, i }) => ({ ...measure(p, stats, goal, seed + 41, 20), i }))
      .sort(score)
    stats[best.i]++
    added.push(best.i)
    seed += 100
  }
  return { stats, added }
}

function addPoints(p, splits, goals, seed) {
  const points = {}
  for (const role of roles) {
    const { stats, added } = allocate(p, splits[role], goals[role], seed)
    splits[role] = stats
    points[role] = added
  }
  return points
}

function sample(p, splits, goals, seed, n) {
  return Object.fromEntries(
    roles.map((role) => [role, measure(p, splits[role], goals[role], seed, n, true)]),
  )
}

function rates(p, splits, goals, seed) {
  const rows = sample(p, splits, goals, seed, trials)
  return { farm: summarize(rows.farm, 'frag'), push: summarize(rows.push, 'push') }
}

function remainingXP(level, xp, end) {
  let remaining = -xp
  for (let i = level; i < end; i++) remaining += levelXP(i)
  return remaining
}

// Screen purchases against the full remaining XP horizon. Rank supported
// relative changes by how much of the route can benefit, with a cost penalty
// in units of the relevant fragment. The wallet is never spent in a trial.
function purchase(p, splits, goals, bank, rate, horizon, seed, confidence, limited) {
  const candidates = []
  for (const item of nextBuys(p)) {
    if (limited && item.id !== 12) continue
    const { currency, cost } = item
    if (currency === 0 && bank[0] < cost) continue
    const wait = digs(cost - bank[currency] - 1e-8, rate.loot[currency])
    if (!Number.isFinite(wait) || wait >= horizon) continue
    const forecast = bank[currency] + rate.loot[currency] * horizon
    const weight = (1 - wait / horizon) / (1 + cost / Math.max(cost, forecast))
    candidates.push({ ...item, wait, weight })
  }
  if (!candidates.length) return null
  const point = candidates.find((t) => t.id === 12 && t.wait === 0)
  if (point && sum(splits.farm) < sum(caps(p))) return point
  const upgraded = (t) => ({ ...p, up: { ...p.up, [t.id]: t.rank } })
  function gain(t, base, n, offset, verify) {
    const q = upgraded(t),
      next = { ...splits }
    if (t.id === 12) addPoints(q, next, goals, seed + 230)
    const after = sample(q, next, goals, seed + offset, n)
    let score = 0
    for (const role of roles) {
      const a = base[role],
        b = after[role]
      const test = compare(a, b, goals[role].kind, confidenceLevels[confidence[role]])
      const delta = verify
        ? Math.sign(test.delta) * Math.max(0, Math.abs(test.delta) - test.margin)
        : test.delta
      const solid = !verify || test.better || delta < 0
      if (solid) score += delta / Math.max(1, a.score)
    }
    // Guaranteed usable point, even when its measured gain is small.
    if (t.id === 12 && sum(splits.farm) < sum(caps(p))) score = Math.max(score, 0.02)
    return score * t.weight
  }
  const base = sample(p, splits, goals, seed, 6)
  for (const t of candidates) t.priority = gain(t, base, 6, 0, false)
  const shortlist = candidates
    .filter((t) => t.priority > 0)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 2)
  if (!shortlist.length) return null
  const check = sample(p, splits, goals, seed + 100, 40)
  for (const t of shortlist) t.priority = gain(t, check, 40, 100, true)
  return shortlist.filter((t) => t.priority > 0).sort((a, b) => b.priority - a.priority)[0] ?? null
}

function milestone(p, splits, rate, confidence, ticks, bank, xp) {
  const hits = rate.push.floors.reduce((n, [f, v]) => n + (f > p.record ? v : 0), 0)
  return {
    level: p.level,
    record: p.record,
    ticks,
    bank: bank.slice(),
    xp,
    splits: structuredClone(splits),
    push: interval(rate.push, confidence.push),
    odds: chance(hits, rate.push.n, confidence.push),
    farm: interval(rate.farm, confidence.farm),
    avg: rate.push.avg,
    peak: rate.push.peak,
    score: rate.farm.score,
  }
}

export function rotation(
  {
    profile,
    count,
    wallet,
    xp = 0,
    seed = 27013,
    weights = defaults.weights,
    confidence = { farm: 85, push: 85 },
    baselines = {},
  },
  notify = () => {},
) {
  const p = structuredClone(profile),
    bank = wallet.slice(),
    end = p.level + count
  checkWeights(weights, p.asc)
  if (count < 1 || count > 5 || !Number.isInteger(count) || end > 999)
    throw Error('Choose one to five levels within the stage limit.')
  if (
    roles.some(
      (k) => !Number.isInteger(confidence?.[k]) || !Object.hasOwn(confidenceLevels, confidence[k]),
    )
  )
    throw Error('Choose a confidence level for both builds.')
  const goals = { farm: target('frag', 0, { basis: 'ticks', weights }), push: { kind: 'push' } }
  const opening = {},
    splits = {},
    steps = [],
    history = []
  let ticks = 0,
    buys = 0,
    reason = '',
    runs = 0,
    pushed = false,
    purchases = 0
  function report(label, extra = {}) {
    notify({
      label,
      done: p.level - profile.level,
      count,
      steps: steps.length,
      recent: steps.slice(-3),
      ...extra,
    })
  }
  for (const [i, role] of roles.entries()) {
    const saved = baselines[role]
    if (matches(p, role, saved, weights)) opening[role] = saved
    else {
      const label = role === 'farm' ? 'Finding a farm build' : 'Finding a push build'
      report(label)
      const answer = optimize(
        {
          profile: p,
          goal: goals[role],
          mode: 'quick',
          iterations: 250,
          seed: (seed + 700000 * i) >>> 0,
        },
        (v) => {
          if (v.done === 0 && !v.stageRuns) report(label + ' · ' + (v.stage + 1) + '/4')
        },
      )
      opening[role] = baselineOf(answer, p)
      report(label, { baseline: opening[role] })
    }
    splits[role] = opening[role].rate.stats.slice()
  }
  const initialPoints = addPoints(p, splits, goals, seed + 1600000)
  let rate = roles.some((role) => initialPoints[role].length)
    ? rates(p, splits, goals, seed + 1650000)
    : { farm: opening.farm.rate, push: opening.push.rate }
  const initial = structuredClone(rate)
  history.push(milestone(p, splits, rate, confidence, ticks, bank, xp))
  const earned = Array(7).fill(0),
    spent = Array(7).fill(0)
  let xpGained = 0
  // Once a push is booked, spend the rest of that level farming. Evaluate
  // again on new stats. Zero-cost waits are possible only for actual buys.
  while (p.level < end && steps.length < 60) {
    const s = (seed + 2000000 + steps.length * 50000) >>> 0
    report('Level ' + p.level + ' · comparing both builds')
    const toLevel = digs(levelXP(p.level) - xp, rate.farm.xp)
    const horizon = digs(remainingXP(p.level, xp, end), rate.farm.xp)
    if (!Number.isSafeInteger(horizon) || horizon <= 0) {
      reason = 'XP forecast unavailable at this level.'
      break
    }
    const buy = purchase(p, splits, goals, bank, rate.farm, horizon, s, confidence, purchases >= 4)
    // Reserve at least 80% of projected level ticks for the farm build.
    // A push must beat the record achievable by farming alone.
    const pushBudget = Math.min(
      Math.floor((toLevel * rate.farm.ticks * 0.2) / rate.push.ticks),
      Math.floor((levelXP(p.level) - xp) / rate.push.xp),
    )
    const push = reach(rate.push, p.record, pushBudget, confidence.push)
    const farm = reach(rate.farm, p.record, toLevel, confidence.push)
    const different = splits.push.some((n, i) => n !== splits.farm[i])
    const shouldPush =
      different &&
      !pushed &&
      push.runs > 0 &&
      push.floor > farm.floor &&
      !(buy && (buy.wait === 0 || (buy.id === 12 && buy.wait < toLevel)))
    const role = shouldPush ? 'push' : 'farm',
      r = rate[role]
    const untilEmpty = r.speed < 0 && p.speed > 0 ? Math.ceil(p.speed / -r.speed) : Infinity
    const wait = shouldPush ? push.runs : Math.min(toLevel, buy?.wait ?? Infinity)
    const n = Math.min(wait, untilEmpty)
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(Math.ceil(ticks + r.ticks * n))) {
      reason = 'This forecast exceeds the supported tick count.'
      break
    }
    const oldSpeed = p.speed,
      previous = p.record,
      oldLevel = p.level,
      start = splits[role].slice()
    const stepTicks = r.ticks * n
    ticks += stepTicks
    runs += n
    xpGained += r.xp * n
    xp += r.xp * n
    for (let i = 1; i <= 6; i++) {
      const gain = r.loot[i] * n
      bank[i] += gain
      earned[i] += gain
    }
    p.speed = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(p.speed + r.speed * n)))
    p.record = reach(r, p.record, n, confidence.push).floor
    if (shouldPush) pushed = true
    let item = null
    if (xp >= levelXP(p.level) - 1e-7) {
      while (p.level < end && xp >= levelXP(p.level) - 1e-7) {
        xp = Math.max(0, xp - levelXP(p.level))
        p.level++
      }
      pushed = false
      purchases = 0
    } else if (!shouldPush && buy && n === buy.wait) {
      const { id, rank, cost, currency } = buy
      if (bank[currency] + 1e-7 < cost) throw Error('Insufficient funds in forecast.')
      bank[currency] = Math.max(0, bank[currency] - cost)
      spent[currency] += cost
      p.up[id] = rank
      item = { id, rank, cost, currency }
      buys++
      if (id !== 12) purchases++
    }
    const points = addPoints(p, splits, goals, s + 10000)
    const atLevel = oldLevel !== p.level
    const step = {
      role: !n ? 'buy' : role,
      start,
      oldLevel,
      level: p.level,
      previous,
      record: p.record,
      band: shouldPush ? peakBand(r, n, confidence.push) : n ? interval(r, confidence.farm) : null,
      confidence: confidence[role],
      wait: n,
      stepTicks,
      ticks,
      wallet: bank.slice(),
      xp,
      gain: r.xp * n,
      item,
      points,
      splits: structuredClone(splits),
      speed: p.speed,
      empty: n === untilEmpty,
    }
    steps.push(step)
    if (!n && !item) throw Error('No progress possible with the current inputs.')
    // New ranks, allocations, speed exhaustion and Bonker changes invalidate rates.
    const changed =
      item ||
      atLevel ||
      step.empty ||
      (oldSpeed === 0 && p.speed > 0) ||
      (p.ext.bonker && p.record > previous && previous < 100)
    if (changed) rate = rates(p, splits, goals, s + 35000)
    if (atLevel) history.push(milestone(p, splits, rate, confidence, ticks, bank, xp))
  }
  if (p.level < end && !reason) reason = 'Step limit reached. Showing a partial forecast.'
  return {
    mode: 'rotation',
    opening,
    initial,
    initialPoints,
    steps,
    history,
    confidence,
    seed,
    buys,
    level: p.level,
    record: p.record,
    ticks,
    runs,
    earned,
    spent,
    xpGained,
    wallet: bank,
    xp,
    speed: p.speed,
    reason,
  }
}
