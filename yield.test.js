import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo } from './profile.js'
import { player } from './player.js'
import { prepare } from './engine.js'
import { prepare as combat062 } from './engine-062.js'
import { measure, optimize, compare } from './search.js'
import { plan, income } from './planner.js'
import {
  defaults,
  target,
  presets,
  samples,
  iterations,
  maxSimulations,
  checkWeights,
} from './scoring.js'
import { loadProfile } from './saved.js'
const total = (values) => values.reduce((a, b) => a + b, 0)
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8 * Math.max(1, Math.abs(y)), x + ' vs ' + y)

test('Each swing costs one tick at either speed, including a partially boosted dig', () => {
  for (const speed of [0, 12, 1000]) {
    const p = { ...blank(), speed }
    const a = prepare(p)(42)
    assert.equal(a.ticks, player(p).stamina)
    assert.equal(a.seconds, a.ticks - 0.5 * Math.min(speed, a.ticks))
    assert.equal(a.speed, Math.max(0, speed - a.ticks))
  }
})
test('Starting speed, Flurry and free Quake damage do not convert seconds directly to attacks', () => {
  const p = blank()
  p.up[8] = 3
  p.speed = 5000
  const casts = []
  const r = prepare(p)(76, undefined, undefined, (ability, time) => casts.push([ability, time]))
  assert.equal(p.speed - r.speed, r.ticks)
  assert.ok(2 * r.seconds < r.ticks)
  // Flurry first casts after one strike. Its refill is capped at that single spent point.
  assert.deepEqual(casts.filter(([id]) => id === 1), [[1, 0.5]])
  assert.equal(r.ticks, player(p).stamina + 1)
  assert.equal(combat062(p)(76).ticks, player(p).stamina)
  const withoutFlurry = prepare(p, p.stats, false, { abilityMask: 5 })(76)
  assert.equal(withoutFlurry.ticks, player(p).stamina)
  assert.equal(withoutFlurry.seconds * 2, withoutFlurry.ticks)
})
test('Projected per-dig totals and rates agree with the same individual digs', () => {
  const p = demo(),
    run = prepare(p,p.stats,true),
    rows = Array.from({ length: 31 }, (_, i) => run(i))
  const ticks = total(rows.map((r) => r.ticks))
  const g = target('frag', 0, defaults)
  const m = measure(p, p.stats, g, 0, rows.length, true)
  assert.equal(m.totalTicks, ticks)
  close(m.ticks, ticks / rows.length)
  close(m.xpPerRun, total(rows.map((r) => r.xp)) / rows.length)
  close(m.broken, total(rows.map((r) => total(r.counts))) / rows.length)
  assert.equal(m.peak, Math.max(...rows.map((r) => r.floor)))
  assert.equal(m.min, Math.min(...rows.map((r) => r.floor)))
  assert.equal(m.wins, rows.filter((r) => r.floor > p.record).length)
  for (let k = 0; k <= 6; k++) close(m.loot[k], total(rows.map((r) => r.frags[k])) / rows.length)
  assert.equal(m.loot[0], 0)
  const weighted = total(m.loot.slice(1).map((x, i) => x * defaults.weights[i]))
  close(m.score, (1000 * weighted) / m.ticks)
  close(total(m.times), ticks / 1000)
  close(compare(m, m, 'frag').margin, 0)
})
test('Optimizer and planner use identical per-tick and per-minute denominators for every target', () => {
  const p = demo()
  for (const basis of ['ticks', 'minutes']) {
    const settings = { weights: presets.Quantity, basis }
    for (const [kind, index] of [['frag', 0], ['frag', 2], ['block', 0], ['xp'], ['push']]) {
      const g = target(kind, index, settings)
      const a = measure(p, p.stats, g, 13, 13, true),
        b = income(p, 13, 13, g)
      close(b.score, a.score)
      close(b.ticks, a.ticks)
      if (kind !== 'push') {
        const value =
          kind === 'xp'
            ? a.xpPerRun
            : kind === 'frag'
              ? index
                ? a.loot[index]
                : total(a.loot)
              : total(a.units) / 13
        close(a.score, basis === 'ticks' ? (value * 1000) / a.ticks : value / a.minutes)
      }
    }
  }
})
test('Single-weight efficiency matches the corresponding fragment yield', () => {
  const p = demo(),
    g = target('frag', 0, { basis: 'ticks', weights: [0, 0, 0, 0, 0, 1] })
  const rate = (goal) => measure(p, p.stats, goal, 78, 20).score
  assert.equal(rate(g), rate(target('frag', 6, defaults)))
  assert.throws(() => checkWeights(g.weights, 0))
  for (const w of [
    [-1, 1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0, 0],
    [1, 1],
    Array(6).fill(Infinity),
    [1, 1, 1, 1, 1, 1001],
  ])
    assert.throws(() => checkWeights(w))
})
test('Iteration budgets cover all four passes and honor single-value precision', () => {
  const p = blank()
  for (const [mode, value] of Object.entries(iterations)) {
    const n = mode === 'deep' ? 365 : value
    const frames = []
    const r = optimize(
      { profile: p, goal: target('frag', 0, defaults), mode, iterations: n, seed: 187 },
      (f) => frames.push(f),
    )
    assert.equal(r.current.n, n)
    assert.equal(r.pick.n, n)
    assert.equal(frames.at(-1).ticks, r.ticks)
    assert.equal(frames.at(-1).runs, r.runs)
    assert.deepEqual([...new Set(frames.map((f) => f.stage))], [0, 1, 2, 3])
    for (const frame of frames) assert.equal(frame.perBuild, samples(mode, n)[frame.stage])
    assert.ok(r.runs <= maxSimulations(mode, n))
    assert.ok(frames.some((f) => f.stage === 3 && f.stageRuns > 0 && f.stageRuns < n))
    assert.ok(
      frames.every(
        (f, i) => !i || (f.runs >= frames[i - 1].runs && f.ticks >= frames[i - 1].ticks),
      ),
    )
  }
  for (const n of [NaN, 99, 20001, 100.1]) assert.throws(() => samples('quick', n))
  assert.equal(samples('deep', 20000)[3], 20000)
})
test('The projected tick budget sums every step, with no ticks for a ready purchase', () => {
  const profile = blank(),
    wallet = Array(7).fill(0),
    goal = target('xp', undefined, defaults)
  wallet[1] = 0.5
  const first = plan({ profile, wallet, goal, mode: 'buys', count: 1, pin: 9 })
  assert.equal(first.ticks, 0)
  assert.equal(first.steps[0].stepTicks, 0)
  const r = plan({ profile, goal, mode: 'levels', count: 2 })
  assert.ok(r.ticks > 0)
  close(r.ticks, total(r.steps.map((s) => s.stepTicks)))
  assert.equal(r.steps.at(-1).ticks, r.ticks)
})
test('Public beta starts with a generic example and reads only a saved device profile', async t => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw = null
  const saved = { getItem: () => raw }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: saved })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else delete globalThis.localStorage
  })
  assert.equal((await loadProfile(assert.fail)).profile.source, 'Example')
  raw = JSON.stringify(blank())
  assert.deepEqual((await loadProfile(assert.fail)).profile, blank())
})
