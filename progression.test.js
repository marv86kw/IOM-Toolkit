import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo, parseSave } from './profile.js'
import { gradeLimit } from './intake.js'
import { available } from './infer.js'
import { nextPrice } from './costs.js'
import { bestWindow } from './rotation.js'
import { plan } from './planner.js'
import { prepare } from './engine.js'
import { optimize } from './search.js'
import { target, defaults } from './scoring.js'

test('shop unlocks track highest stage and Ascension independently of Arch level', () => {
  const p = { ...blank(), level: 92, record: 3, asc: 1 }
  const check = (k, want) => {
    assert.equal(available(p).includes(k), want)
    assert.equal(!!nextPrice(p, k), want)
  }
  check(11, true)
  check(12, false)
  p.level = 2
  p.record = 4
  check(12, true)
  p.record = 92
  check(55, false)
  p.asc = 2
  check(55, true)
  p.asc = 0
  check(12, false)
})

test('card choices use the stage, tier, ascension and Arch-specific unlock, preserving owned grades', () => {
  assert.equal(gradeLimit('dirt3', 1, 23, true), 0)
  assert.equal(gradeLimit('dirt3', 1, 24, false), 3)
  assert.equal(gradeLimit('dirt3', 1, 24, true), 4)
  assert.equal(gradeLimit('div1', 0, 150, true), 0)
  assert.equal(gradeLimit('dirt4', 1, 150, true), 0)
  assert.equal(gradeLimit('dirt4', 2, 80, true), 0)
  assert.equal(gradeLimit('dirt4', 2, 81, true), 4)
  assert.equal(gradeLimit('dirt3', 2, 1, true, 4), 4)
  const profile = { ...blank(), asc: 1, infernalArch: true }
  assert.equal(parseSave(JSON.stringify({ format: 'iom-tools/1', profile })).infernalArch, true)
})

test('a supported push can use more than a fifth of a level, or none if farming reaches it', () => {
  const farm = { n: 100, xp: 1, ticks: 100, floors: [[5, 100]] }
  const push = {
    ...farm,
    floors: [
      [6, 20],
      [5, 80],
    ],
  }
  const result = bestWindow({ farm, push }, 5, 20, 85)
  assert.equal(result.floor, 6)
  assert.ok(result.runs > 4 && result.runs <= 20)
  assert.equal(bestWindow({ farm, push }, 5, result.runs - 1, 85).runs, 0)
  assert.equal(bestWindow({ farm: push, push }, 5, 20, 85).runs, 0)
})

test('a funded level can buy more than four ordinary ranks without spending future income', () => {
  const profile = { ...blank(), level: 8, record: 6, asc: 1 }
  const wallet = [0, 10000, 5000, 3000, 400, 30, 0]
  const r = plan({ mode: 'rotation', profile, count: 1, wallet })
  const regular = r.steps.filter((s) => s.item && s.item.id !== 12)
  assert.ok(regular.length > 4)
  assert.ok(r.steps.every((s) => s.wallet.every((v) => v >= 0)))
  assert.equal(r.level, 9)
  wallet.forEach((v, i) => assert.ok(Math.abs(v + r.earned[i] - r.spent[i] - r.wallet[i]) < 1e-6))
})

test('averaging reward rolls leaves actual dig paths intact and reduces loot variance', () => {
  const p = demo(),
    raw = prepare(p),
    expected = prepare(p, p.stats, true)
  const x = [],
    y = []
  for (let i = 10003; i < 10303; i++) {
    const a = raw(i),
      b = expected(i)
    for (const key of ['ticks', 'seconds', 'speed', 'counts', 'floor'])
      assert.deepEqual(a[key], b[key])
    x.push(a.frags[5])
    y.push(b.frags[5])
  }
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length
  const variance = (v) => mean(v.map((u) => u * u)) - mean(v) ** 2
  assert.ok(variance(y) < variance(x))
  assert.ok(Math.abs(mean(y) / mean(x) - 1) < 0.04)
})

test('default runs reproduce the same build, while an explicit seed changes the verification digs', () => {
  const profile = { ...blank(), level: 5, record: 4, stats: [3, 0, 1, 0, 1, 0, 0] }
  const opts = { profile, goal: target('frag', 0, defaults), mode: 'quick', iterations: 150 }
  const a = optimize(opts)
  assert.deepEqual(optimize(opts), a)
  assert.equal(a.verified, 2)
  const b = optimize({ ...opts, seed: 123456 })
  assert.notEqual(a.seed, b.seed)
  assert.notDeepEqual(a.current.loot, b.current.loot)
})
