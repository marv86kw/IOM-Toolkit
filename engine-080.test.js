import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo } from './profile.js'
import { infernal, player, roundStatFor } from './player.js'
import { blockIDs, blocks, distribution } from './tables.js'
import {
  attackTarget, checkCrosshairs, checkPeriod, creditedBlock, forRolls, layoutFor, prepare,
  rawArmor, spawnChance, stageFactors, strikeDamage, wholeChance,
} from './engine.js'

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' differs from ' + expected)
}

// An early Instacharge is a deterministic way to recast an active ability,
// reproducing the observed effect of a refresh without injecting Fairy rolls.
test('Active recasts add remaining strikes or seconds and affect subsequent breaks', () => {
  const p = blank()
  p.level = p.record = 50
  p.ext.avada = 1
  p.up = { 8: 3, 10: 5, 31: 10 }
  for (const [skill, initial, secondTime, times] of [
    [0, 10, 2, [9, 18, 28]],
    [1, 10, 1.5, [5, 10, 15]],
    [2, 20, 2, [10, 19, 26]],
  ]) {
    const run = prepare(p, p.stats, false, { abilityMask: 1 << skill })
    const casts = [], breaks = []
    const result = run(1, undefined, time => breaks.push(time), (...args) => casts.push(args))
    assert.deepEqual(casts.slice(0, 2), [[skill, 1, initial], [skill, secondTime, 2 * initial - 1]])
    assert.deepEqual(breaks.slice(0, 3), times)
    // Each Flurry grants stamina only up to the cap. The recast restores
    // two spent swings after the first cast restored one.
    assert.equal(result.ticks, skill === 1 ? 103 : 100)
  }
})

// No Speed, Auto-Tap or crits. Seed 2 has no instant recasts.
// At one attack per second the next dig opens with three 100 HP dirt tiles.
function build(mask, options = {}) {
  const p = blank()
  p.level = 50
  p.record = 50
  p.ext.avada = 1
  p.up = { 3: mask === 1 ? 3 : mask === 2 ? 10 : 28, 8: 3, 10: 5, 23: mask === 4 ? 5 : 0 }
  const run = prepare(p, p.stats, false, { abilityMask: mask, ...options })
  return { run, stats: player(p) }
}

function dig(run, seed) {
  const casts = [], breaks = []
  const result = run(seed, undefined, (time, id) => breaks.push([time, id]),
    (skill, time) => casts.push([skill, time]))
  return { casts, breaks, ticks: result.ticks, seconds: result.seconds }
}

test('Enrage keeps the five strikes left after the last five stamina hits', () => {
  const { run, stats } = build(1)
  assert.equal(stats.duration, 10)
  assert.equal(stats.damage, 10)
  assert.equal(stats.rageDamage, 12)
  const first = dig(run, 2)
  assert.deepEqual(first.casts, [[0, 1], [0, 51], [0, 101]])
  assert.equal(first.ticks, 106)
  const second = dig(run, 1)
  assert.deepEqual(second.casts[0], [0, 45])
  // Five hits at 12 plus four at 10. Each following tile takes ten hits.
  assert.deepEqual(second.breaks.slice(0, 3), [[9, 0], [19, 0], [29, 0]])
})

test('Flurry resumes for 7.5 attack seconds without a second stamina grant', () => {
  const { run, stats } = build(2)
  // Red-only mark rolls change the random stream. Seed 0 has no Stamina Mod refund.
  const first = dig(run, 0)
  assert.deepEqual(first.casts, [[1, 1], [1, 111]])
  assert.equal(first.ticks, 126)
  const second = dig(run, 1)
  assert.deepEqual(second.casts, [[1, 108]])
  // Fifteen fast swings remain. The expiry gap is charged exactly once.
  assert.deepEqual(second.breaks.slice(0, 3), [[5, 0], [13, 0], [23, 0]])
  assert.equal(second.ticks, stats.stamina + stats.flurryGain)
})

test('Flurry also accounts for three extra swings from a late Stamina Mod refund', () => {
  const { run, stats } = build(2)
  const first = dig(run, 2)
  assert.deepEqual(first.casts, [[1, 1], [1, 111]])
  assert.equal(first.ticks, 126 + stats.refundGain)
  const second = dig(run, 1)
  assert.deepEqual(second.casts, [[1, 106.5]])
  assert.deepEqual(second.breaks.slice(0, 3), [[5, 0], [14.5, 0], [24.5, 0]])
  assert.equal(second.ticks, stats.stamina + stats.flurryGain)
})

test('Quake continues for five strikes on a fresh board and then expires', () => {
  const { run, stats } = build(4)
  assert.equal(stats.quakeHits, 10)
  const first = dig(run, 2)
  assert.deepEqual(first.casts, [[2, 1], [2, 171]])
  assert.equal(first.ticks, 176)
  const second = dig(run, 1)
  assert.deepEqual(second.casts[0], [2, 165])
  // The two rear tiles each took five splash hits worth two damage.
  assert.deepEqual(second.breaks.slice(0, 3), [[10, 0], [19, 0], [28, 0]])
})

test('Fresh builds and independent digs start clean for each ability and all together', () => {
  for (const mask of [0, 1, 2, 4, 7]) {
    const ongoing = build(mask).run
    const independent = build(mask, { carryCooldowns: false }).run
    const fresh = build(mask).run
    assert.deepEqual(dig(ongoing, 2), dig(independent, 2))
    const clean = dig(fresh, 1)
    assert.deepEqual(dig(independent, 1), clean)
    assert.deepEqual(dig(independent, 1), clean)
    if (mask) assert.notDeepEqual(dig(ongoing, 1), clean)
    else assert.deepEqual(dig(ongoing, 1), clean)
  }
})

test('Per-roll thresholds preserve the panel, clamp extremes and stabilize decimal ties', () => {
  const shown = Object.freeze({
    crit: 0.1175, superCrit: 0.1175, ultra: 0.1175, xpChance: 0.1175, lootChance: 0.1175,
    speedChance: 0.1175, refundChance: 0.1175, gleam: 0.115, instant: 0.115,
    auto: 0.127, gold: 0.29, lootMod: 7.1285,
  })
  assert.deepEqual(forRolls(shown), {
    crit: 0.117, superCrit: 0.118, ultra: 0.117, xpChance: 0.11, lootChance: 0.118,
    speedChance: 0.117, refundChance: 0.118, gleam: 0.11, instant: 0.12,
    auto: 0.12, gold: 0.29, lootMod: 7.1285,
  })
  assert.equal(wholeChance(0.12999999), 0.12)
  assert.equal(forRolls({ ...shown, instant: 0.11499999 }).instant, 0.11)
  assert.equal(forRolls({ ...shown, xpChance: 0.12 }).xpChance, 0.12)
  assert.equal(forRolls({ ...shown, crit: 1.1 }).crit, 1)
  assert.equal(forRolls({ ...shown, auto: -0.01 }).auto, 0)
})

test('XP Mod floors once after all sources and uses the same gate for average payouts', () => {
  const p = blank()
  p.level = 42
  p.stats = [0, 0, 0, 25, 17, 0, 0]
  p.up = { 4: 9 }
  const a = player(p)
  close(a.xpChance, 0.1135)
  assert.equal(forRolls(a).xpChance, 0.11)
  const sampled = prepare(p)(2)
  const expected = prepare(p, p.stats, true)(2)
  assert.deepEqual(sampled.counts, expected.counts)
  const base = expected.counts.reduce((sum, n, i) =>
    sum + n * creditedBlock(p, a, blockIDs[i]).xp, 0)
  assert.ok(base > 0)
  close(expected.xp, base * (1 + 0.11 * (a.xpMod - 1)))
})

test('Credited XP and fragments retain the full multiplier and block products', () => {
  const p = demo()
  p.ext.ascBundle = 1
  p.cards.div3 = 3
  const a = player(p, p.stats, { preciseCombat: true, preciseGains: true })
  const b = creditedBlock(p, a, 'div3')
  close(a.xp, 3.3925)
  close(a.frag, 2.2388620968)
  close(b.xp, 915.975)
  close(b.frag, 0.134331725808)
})

function stream(...values) {
  return {
    next() {
      assert.ok(values.length, 'unexpected random draw')
      return values.shift()
    },
  }
}

test('A new blue target pays now, a later blue waits, and gold is fixed before Auto-Tap', () => {
  assert.equal(spawnChance, 0.022)
  const slots = Array.from({ length: 24 }, (_, i) => ({ i, hp: i < 4 ? 1 : 0, mark: 0 }))
  const taps = []
  const tap = tile => {
    taps.push([tile.i, tile.gold])
    tile.hp = 0
  }
  const aim = stream(0.02199, 0.022, 0, 0)
  const rng = stream(0.1, 0.5, 0.2, 0.7, 0.3, 0.3)
  checkCrosshairs(slots, 0, aim, rng, 0.7, tap, 0.2)
  assert.deepEqual(slots.slice(0, 4).map(tile => tile.mark), [1, 0, 2, 1])
  assert.deepEqual(taps, [])
  assert.equal(attackTarget(slots, 0, tap), 1)
  assert.deepEqual(taps, [[0, true]])
  // Only the unmarked survivor draws on the next check. The red stays.
  checkCrosshairs(slots, 1, stream(0.9), stream(), 0.7, tap, 0.2)
  assert.deepEqual(taps, [[0, true], [3, false]])
  assert.equal(slots[2].mark, 2)
})

test('The crosshair clock retains each ascension’s own phase over dig boundaries', () => {
  for (const asc of [0, 1, 2]) {
    const p = demo()
    p.asc = asc
    p.speed = 1e7
    const period = checkPeriod(asc)
    assert.equal(period, [20, 18, 16][asc])
    const start = (initialPhase = 0) => prepare(p, p.stats, false, { abilityMask: 0, initialPhase })
    const run = start()
    const phase = (run(41).ticks * 10) % period
    const next = run(42)
    assert.notEqual(phase, 0)
    assert.deepEqual(next, start(phase)(42))
    assert.notDeepEqual(next, start()(42))
    assert.throws(() => start(period), /phase/)
  }
})

test('Divine armor rounds once after scaling, damage can be zero and S300 steps once', () => {
  const armor = rawArmor(blocks.div1[1], 3)
  assert.equal(armor, 816.75)
  const scaled = roundStatFor(66)(armor * stageFactors(124).armor)
  assert.equal(scaled, 1225)
  assert.equal(strikeDamage(1224 - scaled), 0)
  assert.equal(strikeDamage(1225 - scaled), 0)
  assert.equal(strikeDamage(1226 - scaled), 1)
  assert.equal(strikeDamage(0.2), 0)
  assert.equal(strikeDamage(0.5), 1)
  assert.deepEqual(stageFactors(149), { hp: 2, armor: 1.5 })
  assert.deepEqual(stageFactors(150), { hp: 4, armor: 1.5 })
  assert.deepEqual(stageFactors(299), { hp: 16, armor: 1.5 ** 3 })
  assert.deepEqual(stageFactors(300), { hp: 32, armor: 1.5 ** 4 })
  assert.deepEqual(stageFactors(301), stageFactors(300))
})

test('Only A0 skips the S74 and S99 layouts, and Divine stays at one in 30 on ordinary S100–148', () => {
  for (const stage of [74, 99]) {
    assert.equal(layoutFor(stage, 0), undefined)
    for (const asc of [1, 2]) assert.equal(layoutFor(stage, asc).length, 24)
  }
  for (let stage = 100; stage <= 148; stage++)
    assert.equal(distribution.find(([start]) => stage >= start)[1][6], 30)
  assert.equal(layoutFor(149, 2).length, 24)
})

test('OB26 changes a 26.5 attack from 26 to 27', () => {
  const p = blank()
  p.up = { 9: 15, 36: 3 }
  p.ext.obelisk = 25
  assert.equal(player(p).damage, 26)
  p.ext.obelisk = 26
  assert.equal(player(p).damage, 27)
  assert.equal(roundStatFor(26)(26.49999), 26)
})

test('Geoduck chest bonus is uncapped in A0 and capped at 50% / 75% after ascension', () => {
  for (const asc of [0, 1, 2]) {
    const p = blank()
    p.asc = asc
    p.ext.chests = 400
    const fragment = () => player(p, p.stats, { preciseGains: true }).frag
    const base = fragment()
    p.ext.geoduck = 1
    close(fragment() / base, [2, 1.5, 1.75][asc])
  }
})

test('Infernal Arcana and BH29 apply once, with a supplied external total taking precedence', () => {
  const p = blank()
  p.asc = 1
  p.ext.arcanaInfernal = 2
  p.ext.bh29 = 1
  close(infernal(p), 1.0111 * 1.05)
  p.ext.infernalMulti = 1.25
  assert.equal(infernal(p), 1.25)
})

test('Divine I multiplies damage, A1 cards grant Gleaming, and Ascension Bundle boosts Loot Mod', () => {
  const p = blank()
  p.asc = 1
  p.level = 30
  p.stats[0] = 30
  p.cards.div1 = 4
  p.ext.totalInf = 100
  assert.equal(player(p).damage, 58)
  assert.equal(player(p).rageDamage, 67)
  p.cards = { myth1: 4, div2: 4 }
  const plain = player(p)
  close(plain.gleam, 0.03264)
  assert.equal(forRolls(plain).gleam, 0.03)
  p.ext.ascBundle = 1
  const bundle = player(p)
  assert.equal(bundle.gold, plain.gold)
  close(bundle.auto - plain.auto, 0.05)
  close(bundle.lootMod / plain.lootMod, 1.1)
})

test('The final stamina strike can reach the next stage without clearing it', () => {
  const entered = [], cleared = []
  const out = prepare(blank())(20, (f, tick) => entered.push([f, tick]),
    undefined, undefined, f => cleared.push(f))
  assert.deepEqual(entered, [[1, 0], [2, 100]])
  assert.equal(out.floor, 2)
  assert.equal(out.ticks, 100)
  assert.deepEqual(cleared, [1])
})
