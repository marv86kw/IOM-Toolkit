import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo } from './profile.js'
import { player } from './player.js'
import { prepare, blockBase } from './engine.js'
import { prepare as previous } from './engine-072.js'
import { blockChecks, clockCheck, displayBounds } from './diagnostics.js'
import { simulateRate, evaluate } from './accuracy.js'
import { study, pairedStudy } from './study.mjs'
import { measured } from './field-check.js'
import { measures } from './pilot-data.js'
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(b)), a + ' vs ' + b)

test('Digsite uses unrounded factors, card effects and mod icons separately', () => {
  const p = blank()
  p.asc = 2
  Object.assign(p.up, { 19: 10, 46: 21, 41: 1, 38: 4, 27: 2, 5: 3, 4: 3 })
  p.ext.infernalMulti = 1.03456
  p.ext.totalInf = 75
  p.cards = { dirt2: 4, dirt3: 4, rare3: 3 }
  const a = player(p, p.stats, { preciseGains: true }),
    b = player(p)
  assert.notEqual(a.xp, b.xp)
  assert.notEqual(a.frag, b.frag)
  const block = blockBase(p, a, 'rare3')
  close(block.xp, 3.15 * 1.5 * a.xp)
  close(block.frag, 0.04 * 1.5 * a.frag)
  const check = blockChecks(p)
  close(check.multi, 4.89)
  const variants = check.rows.find((row) => row.id === 'rare3').cases
  assert.equal(variants.length, 4)
  for (const r of variants) {
    const xp = block.xp * (r.mod ? a.xpMod : 1)
    const stacked = xp * (r.gleam ? 4.89 : 1)
    close(r.stackedXP, stacked > 100 ? Math.floor(stacked) : Math.round(1000 * stacked) / 1000)
    close(r.xp, xp > 100 ? Math.floor(xp) : Math.round(1000 * xp) / 1000)
    close(
      r.frag,
      Math.round(block.frag * (r.gleam ? 4.89 : 1) * (r.mod ? a.lootMod : 1) * 1000) / 1000,
    )
  }
  assert.ok(
    blockChecks(blank()).rows.every(
      (row) => row.cases.length === 2 && !row.id.startsWith('div') && !row.id.endsWith('4'),
    ),
  )
})

test('counter sensitivity uses the difference of both screens, including mixed units', () => {
  const rows = {
    bank: { before: '100k', after: '80k', delta: 20000 },
    xp: { before: '10m', after: '14m', delta: 4e6 },
  }
  const [lo, hi] = displayBounds(rows, 'xp', 200000)
  close(lo, -24)
  close(hi, 40)
  rows.xp = { before: '99400', after: '101k', delta: 1600 }
  const [x, y] = displayBounds(rows, 'xp', 80)
  close(x, 100 * (1520 / 2600 - 1))
  close(y, 100 * (1680 / 1100 - 1))
  rows.xp = { before: '10m', after: '11m', delta: 1e6 }
  assert.equal(displayBounds(rows, 'xp', 3), null)
  assert.equal(displayBounds({ bank: { delta: 1 }, xp: { delta: 1 } }, 'xp', 3), null)
})

test('XP per fragment cancels shared time scaling and suppresses incomplete comparisons', () => {
  const inputs = measures.map((key) => ({ key, predicted: 11, actual: 10 }))
  const c = clockCheck(inputs, 1)
  close(c.ratio.error, 0)
  close(c.fragments.error, 10)
  inputs.at(-1).predicted = 12
  close(clockCheck(inputs, 1).ratio.error, 100 * (12 / 11 - 1))
  const noDiv = inputs.filter((r) => r.key !== 'div')
  assert.equal(clockCheck(noDiv, 1), null)
  assert.ok(clockCheck(noDiv, 0))
  assert.equal(clockCheck(inputs.slice(0, -1), 1), null)
  assert.equal(
    clockCheck(
      inputs.map((g) => ({ ...g, actual: 0 })),
      2,
    ),
    null,
  )
})

test('expected vs. raw replay carry speed forward and do not mix cached or saved values', () => {
  const p = { ...demo(), source: 'Manual', speed: 12, asc: 2, record: 100 }
  Object.assign(p.up, { 19: 20, 46: 10 })
  const state = structuredClone(p),
    expected = prepare(state, state.stats, true)
  let xp = 0,
    seconds = 0
  for (let i = 0; i < 128; i++) {
    const d = expected(170000 + i)
    xp += d.xp
    seconds += d.seconds
    state.speed = d.speed
  }
  const payload = measured(
    p,
    {
      before: { bank: '30k', xp: '100', level: String(p.level) },
      after: { bank: '5k', xp: '600', level: String(p.level) },
    },
    {},
  ).payload
  const cache = new Map()
  const get = (source) =>
    evaluate(
      [{ status: 'accepted', date: 'Local', seq: 1, submission: payload }],
      'xp',
      false,
      '',
      undefined,
      source,
      cache,
    ).summary.predicted
  close(get(''), (1000 * xp) / seconds)
  close(get('raw'), simulateRate(p, 128, false).xp)
  assert.notEqual(get(''), get('raw'))
  const a = player(p)
  close(get('stacked'), get('') * (1 + a.gleam * (a.gleamMult - 1)))
  assert.ok(get('stacked') > get(''))
  assert.equal(cache.size, 3)
  assert.equal(p.speed, 12)
})

test('streamed kills reproduce complete dig gains without changing timing or RNG', () => {
  const p = demo(),
    run = prepare(p)
  let time = 0,
    xp = 0,
    frags = 0,
    broken = 0
  const tracked = run(30, undefined, (now, id, x, f) => {
    assert.ok(now >= time)
    time = now
    xp += x
    frags += f
    broken++
  })
  assert.deepEqual(tracked, prepare(p)(30))
  close(xp, tracked.xp)
  close(
    frags,
    tracked.frags.reduce((a, b) => a + b, 0),
  )
  assert.ok(time <= tracked.seconds)
  assert.equal(
    broken,
    tracked.counts.reduce((a, b) => a + b, 0),
  )
})

test('paired benchmark validates the analytical baseline and labels sparse evidence', () => {
  const p = { ...demo(), speed: 1e8 },
    start = structuredClone(p)
  const a = study(p, 20000, 32, 170000)
  assert.deepEqual(p, start)
  close(a.byReward.xp.expected, 20 * simulateRate(p, 32).xp)
  assert.equal(a.byReward.xp.range95, null)
  assert.ok(a.meanUncertainty)
  assert.ok(a.scenarios.noXPMod.xp <= a.byReward.xp.expected + 1e-5)
  close(a.scenarios.noXPMod.fragments, a.byReward.fragments.expected)
  close(a.scenarios.current.xp, a.scenarios.noGleam.xp)
  close(a.scenarios.priorStacking.fragments, a.scenarios.current.fragments)
  assert.equal(a.scenarios.current.ratioPct, null)
  const replay = study({ ...p, speed: 0 }, 1000, 32, 234)
  assert.equal(replay.meanUncertainty, null)
  assert.throws(() => study(p, 300, 32, 10))
})

test('isolating XP roll precision preserves fragment rewards on the same blocks', () => {
  const p = demo()
  p.up[4] += 7
  const { xpChance, xpMod } = player(p)
  close(xpChance, 0.0635)
  const { scenarios, byReward } = study(p, 20000, 32, 170000)
  for (const [rule, chance] of [['current', 0.06], ['xpTenths', 0.063], ['xpUnrounded', 0.0635]]) {
    close(scenarios[rule].xp / scenarios.noXPMod.xp, 1 + chance * (xpMod - 1))
    close(scenarios[rule].fragments, byReward.fragments.expected)
  }
  close(scenarios.current.xp, byReward.xp.expected)
})

test('paired study restarts six batches, matches seeds and weights each burn once', () => {
  const profile = { ...demo(), speed: 7 }
  const row = { profile, width: 2000, abilityMask: 2, actual: { xp: 20000, div: 0 } }
  const pair = pairedStudy([row, { ...row, width: 1000 }, { ...row, abilityMask: 0, actual: {} }], 2)
  assert.equal(profile.speed, 7)
  assert.equal(pair.digsPerSetup, 12)
  for (const [key, engine] of [['v072', previous], ['live', prepare]]) {
    const { windows, scores, setups } = pair[key]
    assert.equal(setups, 2)
    assert.equal(scores.xp.n, 2)
    assert.deepEqual(scores.div, { n: 0, mape: null, pooledBiasPct: null })
    let xp = 0, time = 0
    for (const seed of [170000, 850000, 2700000, 4120000, 5800000, 7260000]) {
      const p = { ...profile }
      const run = engine(p, p.stats, true, { abilityMask: 2 })
      for (const i of [seed, seed + 1]) {
        const d = run(i)
        xp += d.xp
        time += d.seconds
        p.speed = d.speed
      }
    }
    const expected = xp * 1000 / time
    close(windows[0].xp.expected, 2 * expected)
    close(windows[1].xp.expected, expected)
    assert.notEqual(windows[2].xp.expected, windows[0].xp.expected)
    close(scores.xp.mape, 50 * (Math.abs(2 * expected / 20000 - 1) + Math.abs(expected / 20000 - 1)))
    close(scores.xp.pooledBiasPct, 100 * (3 * expected / 40000 - 1))
  }
  assert.throws(() => pairedStudy([{ ...row, abilityMask: 8 }]))
})

test('continuous windows pair XP with fragments and exclude an incomplete tail', () => {
  const p = demo()
  const a = study(p, 1000, 160, 900000, { xp: 120, fragments: 10 })
  assert.equal(a.complete, Math.floor(a.seconds / 1000))
  assert.equal(a.xpPerFragment.actual, 12)
  close(a.xpPerFragment.expected, a.byReward.xp.expected / a.byReward.fragments.expected)
  assert.ok(a.xpPerFragment.complete >= 100)
  const [lo, hi] = a.xpPerFragment.range95
  assert.ok(lo > 0 && lo < hi)
  close(a.scenarios.legacyGleam.xp, a.scenarios.current.xp)
  assert.equal(a.scenarios.noLootMod.xp, a.scenarios.current.xp)
})

test('Gleaming on fragments alone preserves both the visible base XP and simulated loot', () => {
  const p = { ...demo(), asc: 2, record: 100 }
  Object.assign(p.up, { 19: 30, 46: 23 })
  const panel = blockChecks(p)
  close(panel.multi, 5.07)
  for (const block of panel.rows) {
    const [base, mod, shining, both] = block.cases
    assert.equal(shining.xp, base.xp)
    assert.equal(both.xp, mod.xp)
    assert.ok(shining.stackedXP > shining.xp)
    if (base.frag) assert.ok(shining.frag > base.frag)
  }
  const { current, priorStacking, legacyGleam } = study(p, 20000, 32).scenarios
  close(current.fragments, priorStacking.fragments)
  close(current.xp, legacyGleam.xp)
  assert.ok(current.fragments > legacyGleam.fragments)
  close(priorStacking.xp / current.xp, 1 + 0.03 * (5.07 - 1))
})

test('Gleaming changes only fragments on the same sampled and averaged dig paths', () => {
  const p = { ...demo(), asc: 2, record: 100 }
  Object.assign(p.up, { 19: 30, 46: 23 })
  const noBonus = structuredClone(p)
  noBonus.up[46] = 0
  const without = structuredClone(p)
  without.up[19] = 0
  assert.equal(player(without).gleam, 0)
  for (const averaged of [false, true]) {
    const current = prepare(p, p.stats, averaged)
    const legacy = prepare(p, p.stats, averaged, { legacyGleamXP: true })
    const lower = prepare(noBonus, p.stats, averaged)
    const off = prepare(without, p.stats, averaged)
    let bonuses = 0
    for (let seed = 0; seed < 32; seed++) {
      const rewards = []
      const actual = current(seed, undefined, (_, id, xp) => rewards.push([id, xp]))
      const original = legacy(seed)
      const plain = []
      const base = off(seed, undefined, (_, id, xp) => plain.push([id, xp]))
      const rank0 = lower(seed)
      assert.deepEqual(rewards, plain)
      assert.deepEqual({ ...actual, xp: original.xp }, original)
      assert.deepEqual({ ...actual, frags: base.frags }, base)
      assert.equal(actual.xp, rank0.xp)
      for (const [j, gain] of actual.frags.entries()) {
        assert.ok(gain >= rank0.frags[j] && rank0.frags[j] >= base.frags[j])
        if (gain > base.frags[j]) bonuses++
      }
    }
    assert.ok(bonuses > 0)
  }
})

test('Stage 70 XP evidence rules out the previous bonus within the counter precision', () => {
  // One pre-break and one post-break reading for an XP Mod Legendary.
  // The balance increments in 1K display steps. This is a bound, not an exact delta.
  const fits = (xp, from, to) => Math.abs(xp - (to - from) * 1000) < 1000
  assert.ok(fits(4027, 148, 152))
  assert.ok(!fits(4027 * 5.07, 148, 152))
  // Ordinary and modified block readouts on the complete board. The three
  // XP icons are two dirt blocks and the Legendary above.
  const xp = 2 * 55.08 + 2 * 57.541 + 3 * 550 + 3 * 157 + 2 * 23.606 + 349 + 4027 + 7.869 + 1180
  assert.ok(fits(xp, 146, 154))
  assert.ok(!fits(xp * 5.07, 146, 154))
})
