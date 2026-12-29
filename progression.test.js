import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo, parseSave, validate } from './profile.js'
import { gradeLimit } from './intake.js'
import { available, infer } from './infer.js'
import { budget, caps, player } from './player.js'
import { resetProgress } from './joint.js'
import { nextPrice } from './costs.js'
import { bestWindow } from './rotation.js'
import { plan } from './planner.js'
import { prepare } from './engine.js'
import { generate, optimize } from './search.js'
import { target, defaults } from './scoring.js'

test('Stage 42 unlocks the Mythic purchase. Rank 1 raises every unlocked cap on all three ascensions', () => {
  for (const asc of [0, 1, 2]) {
    const p = { ...blank(), asc, level: 94, record: 41 }
    const base = [50, 50, 25, 25, 25, asc ? 10 : 0, asc === 2 ? 10 : 0]
    assert.equal(nextPrice(p, 45), null)
    assert.ok(!available(p).includes(45))
    assert.deepEqual(caps(p), base)
    p.record = 42
    assert.ok(available(p).includes(45))
    assert.equal(nextPrice(p, 45).cost, [5000, 25000, 50000][asc])
    assert.deepEqual(caps(p), base)
    const points = budget(p)
    const xp = player(p).xp
    p.stats[0] = 55
    assert.throws(() => validate(p), /Str/)
    assert.equal(infer(p, { goldMult: 3 }).fixed[45], 1)
    p.up[45] = 1
    assert.deepEqual(caps(p), base.map((v) => v && v + 5))
    assert.equal(budget(p), points)
    assert.equal(player(p).xp, xp * 2)
    p.stats[5] = asc ? 13 : 0
    const saved = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: p }))
    assert.deepEqual(saved.stats, p.stats)
    p.stats[0] = 56
    assert.throws(() => validate(p), /Str/)
    if (asc < 2) {
      resetProgress(saved, asc + 1)
      assert.equal(caps(saved)[0], 50)
      assert.equal(nextPrice(saved, 45), null)
    }
  }
})

test('Divinity above 10 also identifies the purchase when the maxed row is hidden', () => {
  const p = { ...blank(), asc: 1, level: 80, record: 110, stats: [40, 0, 0, 0, 0, 13, 0] }
  assert.equal(infer(p, { goldMult: 3 }).fixed[45], 1)
  p.up[12] = 5
  assert.equal(budget(p), 85)
  assert.equal(caps(p)[0], 50)
  assert.throws(() => validate(p), /Div/)
  p.up[45] = 1
  assert.equal(caps(p)[0], 55)
  assert.equal(caps(p)[6], 0)
  assert.equal(budget(p), 85)
})

test('Before Ascension, the optimizer can use all 55 Strength only after buying the cap upgrade', () => {
  const p = { ...blank(), level: 70, record: 60 }
  for (const rank of [0, 1]) {
    p.up[45] = rank
    const splits = generate(p, 10, () => 0.25)
    assert.equal(Math.max(...splits.map((s) => s[0])), rank ? 55 : 50)
    for (const stats of splits) validate({ ...p, stats })
  }
})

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
