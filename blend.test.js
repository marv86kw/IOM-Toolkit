import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, compare } from './search.js'
import { target, objective, defaults, blendRate } from './scoring.js'
import { demo, blank } from './profile.js'
import { plan } from './planner.js'
import { stageRecorder } from './stage-odds.js'

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9 * Math.max(1, x, y), x + ' vs ' + y)

for (const basis of ['ticks', 'minutes'])
  test('Blend uses pooled ' + basis + ', proportional weights and paired uncertainty', () => {
    const p = demo()
    const goal = (xpShare, scale = 1) =>
      target('blend', 0, { basis, xpShare, weights: defaults.weights.map((x) => x * scale) })
    const run = (g, s = p.stats) => measure(p, s, g, 1234, 32, true)
    const xp = run(target('xp', 0, { ...defaults, basis })),
      frag = run(target('frag', 0, { ...defaults, basis }))
    assert.deepEqual(run(goal(0)), frag)
    assert.deepEqual(run(goal(100)), xp)
    const mid = run(goal(35)),
      more = run(goal(35, 10))
    near(mid.score, xp.score ** 0.35 * frag.score ** 0.65)
    near(more.score, mid.score * 10 ** 0.65)
    const sum = (arr) => arr.reduce((a, b) => a + b, 0)
    near(sum(mid.units) / sum(mid.times), mid.score)
    for (let i = 0; i < 32; i++)
      near(
        mid.units[i],
        mid.score * ((0.35 * xp.units[i]) / xp.score + (0.65 * frag.units[i]) / frag.score),
      )
    const s = p.stats.slice()
    s[s.findIndex((x) => x > 0)]--
    const cmp = compare(mid, run(goal(35), s), 'blend'),
      scaled = compare(more, run(goal(35, 10), s), 'blend')
    near(cmp.delta * 10 ** 0.65, scaled.delta)
    near(cmp.margin * 10 ** 0.65, scaled.margin)
    assert.equal(cmp.better, scaled.better)
  })
test('Invalid balances and inaccessible rarities cannot silently determine a split', () => {
  assert.equal(blendRate(5, 0, 50), 0)
  for (const v of [-1, 101, 10.5, NaN])
    assert.throws(() => objective({ ...target('blend', 0, defaults), xpShare: v }, 0))
  assert.throws(() =>
    objective({ ...target('blend', 0, defaults), weights: [0, 0, 0, 0, 0, 1] }, 0),
  )
  const p = blank()
  const goal = target('blend', 0, defaults)
  assert.doesNotThrow(() => plan({ profile: p, goal, count: 1 }))
})
test('Display both the record and the next target above the sample peak', () => {
  const recorder = stageRecorder(2)
  for (let i = 0; i < 2; i++) {
    for (let j = 1; j <= 155; j++) recorder.enter(j, 2 * (j - 1))
    recorder.finish(400)
  }
  const { rows } = recorder.forecast([155, 155], 157)
  assert.deepEqual(
    rows.map((r) => [r.stage, r.hits]),
    [
      [155, 2],
      [157, 0],
      [158, 0],
    ],
  )
})
