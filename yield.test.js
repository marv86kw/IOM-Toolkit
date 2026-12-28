import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo } from './profile.js'
import { player } from './player.js'
import { prepare } from './engine.js'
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
  const r = prepare(p)(76)
  assert.equal(p.speed - r.speed, r.ticks)
  assert.ok(2 * r.seconds < r.ticks)
  assert.equal(r.ticks, player(p).stamina)
})
test('Projected per-dig totals and rates agree with the same individual digs', () => {
  const p = demo(),
    run = prepare(p),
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
test('A private starting build gets a separate save slot, with the previous device save intact', async (t) => {
  const old = blank(),
    next = demo(),
    storage = new Map([['iom-tools:archaeology:v1', JSON.stringify(old)]])
  const fake = {
    location: { hostname: 'test.chatgpt.site' },
    fetch: async () => new Response(JSON.stringify({ format: 'iom-tools/1', profile: next })),
    localStorage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
  }
  for (const [k, v] of Object.entries(fake)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, k)
    Object.defineProperty(globalThis, k, { value: v, configurable: true })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, k, descriptor)
      else delete globalThis[k]
    })
  }
  const loaded = await loadProfile(assert.fail)
  assert.deepEqual(loaded.previous, old)
  assert.equal(loaded.profile.level, next.level)
  storage.set(loaded.key, JSON.stringify({ ...next, level: next.level + 1 }))
  const again = await loadProfile(assert.fail)
  assert.equal(again.profile.level, next.level + 1)
  assert.deepEqual(again.previous, old)
  storage.clear()
  fake.location.hostname = 'public.example'
  assert.equal((await loadProfile(assert.fail)).profile.source, 'Example')
})
