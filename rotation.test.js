import test from 'node:test'
import assert from 'node:assert/strict'
import { blank } from './profile.js'
import { budget, caps } from './player.js'
import { plan } from './planner.js'
import { levelXP, nextPrice } from './costs.js'
import { optimize } from './search.js'
import { defaults, presets, target } from './scoring.js'
import { chance, peakBand, reach } from './rotation.js'
import { baselineOf, interval, loadBaselines, matches, saveBaseline } from './baselines.js'
import { ticks, rotationText, rotationHTML } from './route-view.js'

const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const forecast = (p, options = {}) => plan({ profile: p, mode: 'rotation', count: 1, ...options })
const early = () => ({ ...blank(), level: 5, record:4, asc: 1, stats: [5, 0, 0, 0, 0, 0, 0] })

test('only relevant, verified optimizer runs become reusable baselines', () => {
  const p = early()
  const run = (goal) => optimize({ profile: p, goal, mode: 'quick', iterations: 100, seed: 999 })
  const farm = run(target('frag', 0, defaults)),
    push = run({ kind: 'push' })
  const a = baselineOf(farm, p),
    b = baselineOf(push, p)
  assert.deepEqual(a.rate.stats, (farm.better ? farm.pick : farm.current).stats)
  assert.equal(b.rate.avg, (push.better ? push.pick : push.current).avg)
  assert.equal(baselineOf(run(target('frag', 0, { ...defaults, basis: 'minutes' })), p), null)
  assert.equal(baselineOf(run(target('frag', 1, defaults)), p), null)
  saveBaseline(p, a)
  saveBaseline(p, b)
  assert.deepEqual(loadBaselines({ ...p, stats: [0, 5, 0, 0, 0, 0, 0] }, defaults.weights), {
    farm: a,
    push: b,
  })
  assert.deepEqual(loadBaselines(p, presets.Quantity), { push: b })
  assert.deepEqual(loadBaselines({ ...p, record: 5 }, defaults.weights), {})
  assert.equal(matches({ ...p, speed: 6000 }, 'push', b), false)
  assert.equal(matches(p, 'push', { ...b, rate: { ...b.rate, floors: [[1, 9]] } }), false)
  const reports = []
  const result = plan({ profile: p, mode: 'rotation', count: 1, baselines: { push: b } }, (r) => {
    if (r.baseline) reports.push(r.baseline.role)
  })
  assert.deepEqual(reports, ['farm'])
  assert.deepEqual(result.opening.push, b)
  assert.deepEqual(forecast(p, { baselines: result.opening }), result)
})

test('charged attempts, empirical peaks, Wilson odds and rate uncertainty respond to confidence', () => {
  const rate = {
    n: 100,
    floors: [
      [40, 1],
      [17, 34],
      [16, 65],
    ],
    positive: 90,
    score: 3,
    se: 0.5,
  }
  assert.deepEqual(peakBand(rate, 1, 85), [16, 17])
  assert.deepEqual(peakBand(rate, 100, 85), [17, 40])
  const push = reach(rate, 16, 100, 85)
  assert.equal(push.floor, 17)
  assert.ok(push.runs < reach(rate, 16, 100, 95).runs)
  assert.equal(reach(rate, 16, push.runs - 1, 85).floor, 16)
  assert.equal(reach(rate, 17, 1000, 85).floor, 17)
  assert.equal(reach(rate, 15, 0, 85).floor, 15)
  assert.ok(chance(35, 100, 85)[0] > chance(35, 100, 95)[0])
  assert.ok(interval(rate, 99)[1] > interval(rate, 85)[1])
  assert.equal(interval({ ...rate, positive: 0 }, 85), null)
})

test('both phases earn resources, debit ticks once and only switch for a superior record', () => {
  const p = early(),
    { opening } = forecast(p)
  const fixture = (role, stats, floor, xp, drop) => ({
    ...opening[role],
    rate: {
      ...opening[role].rate,
      stats,
      avg: floor,
      peak: floor,
      floors: [[floor, opening[role].rate.n]],
      ticks: 1100,
      xp,
      speed: 0,
      loot: [0, 0, 0, 0, 0, drop, 0],
    },
  })
  const push = fixture('push', [5, 0, 0, 0, 0, 0, 0], 9, 1, 0.25)
  const farm = fixture('farm', [0, 5, 0, 0, 0, 0, 0], 3, 1, 0.75)
  const r = forecast(p, { baselines: { push, farm } })
  assert.deepEqual(
    r.steps.map((s) => s.role),
    ['push', 'farm'],
  )
  assert.deepEqual(r.steps[0].band, [9, 9])
  assert.equal(r.record, 9)
  close(r.earned[5], 0.25 * r.steps[0].wait + 0.75 * r.steps[1].wait)
  close(r.ticks, 1100 * r.runs)
  const tie = forecast(p, {
    baselines: { push, farm: fixture('farm', farm.rate.stats, 9, 1, 0.75) },
  })
  assert.equal(
    tie.steps.some((s) => s.role === 'push'),
    false,
  )
  assert.equal(tie.record, 9)
  assert.equal(ticks(2500), '2.5K')
  assert.equal(ticks(999), '999')
  assert.match(rotationHTML(r, 'Route'), /85% projected peak range/)
  assert.match(rotationHTML(r, 'Builds'), /85% CI/)
  assert.match(rotationText(r), /K ticks/)
  assert.doesNotMatch(rotationText(r), /days?|hours?|minutes?/i)
})

test('five levels share one ledger, with paid Stat Points available to each split', () => {
  const p = early(),
    wallet = [0, 1000, 10, 0, 0, 0, 0],
    xp = 1.75
  const original = structuredClone({ p, wallet })
  const r = forecast(p, { wallet, xp, count: 5 })
  assert.equal(r.reason, '')
  assert.deepEqual(r.confidence, { farm: 85, push: 85 })
  assert.deepEqual(
    r.history.map((h) => h.level),
    [5, 6, 7, 8, 9, 10],
  )
  assert.match(rotationHTML(r, 'Income'), /Stat points \+10 · 5 from levels · 5 purchased/)
  assert.equal(r.steps[0].item.id, 12)
  assert.equal(r.steps[0].stepTicks, 0)
  assert.equal(r.steps[0].wallet[1], 992.75)
  assert.equal(r.steps[0].points.farm.length, 1)
  assert.equal(r.steps[0].points.push.length, 1)
  const q = structuredClone(p),
    spent = Array(7).fill(0)
  let total = 0,
    xpCost = 0
  for (const s of r.steps) {
    if (s.item) {
      assert.deepEqual(s.item, nextPrice(q, s.item.id))
      spent[s.item.currency] += s.item.cost
      q.up[s.item.id] = s.item.rank
    }
    while (q.level < s.level) xpCost += levelXP(q.level++)
    assert.ok(s.wallet.every((n) => n >= 0))
    assert.ok(s.record >= s.previous)
    for (const split of Object.values(s.splits)) {
      assert.equal(sum(split), budget(q))
      assert.ok(split.every((n, i) => n <= caps(q)[i]))
    }
    total += s.stepTicks
    close(total, s.ticks)
  }
  close(total, r.ticks)
  assert.deepEqual(spent, r.spent)
  close(r.xpGained + xp, xpCost + r.xp)
  wallet.forEach((v, i) => close(v + r.earned[i] - spent[i], r.wallet[i]))
  assert.deepEqual({ p, wallet }, original)
})

test('reject invalid horizons, confidence levels, negative funds and stale XP', () => {
  const p = early()
  for (const options of [
    { count: 0 },
    { count: 6 },
    { count: 2.5 },
    { confidence: { farm: 85, push: 101 } },
    { confidence: { push: 85 } },
    { wallet: [0, -1, 0, 0, 0, 0, 0] },
    { xp: levelXP(p.level) },
  ]) {
    assert.throws(() => forecast(p, options))
  }
})
