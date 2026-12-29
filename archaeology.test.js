import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, demo, validate, parseSave } from './profile.js'
import { budget, caps, infernal, player, diggyPassive } from './player.js'
import { blockIDs } from './tables.js'
import { prepare as prior } from './engine-061.js'
import { blockRange, prepare } from './engine.js'
import { compare, generate, measure, optimize } from './search.js'

const cases = JSON.parse(readFileSync(new URL('./oracle.json', import.meta.url)))
const close = (x, y, eps = 1e-7) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y)
const sum = (values) => values.reduce((a, b) => a + b, 0)

for (const [i, { profile, runs }] of cases.entries()) {
  test('Legacy XP and v0.6.1 dig paths against Python reference ' + i + ' · all metrics for seeds 0–29', () => {
    // These older no-reward controls used an impossible OB0 with Ascension.
    // Model that same reward state explicitly and keep all reference outputs intact.
    const control =
      profile.asc && profile.ext.obelisk < 66
        ? { ...profile, ext: { ...profile.ext, ob38Claim: 2, ob66Claim: 2 } }
        : profile
    const p = validate(control)
    const run = prior(p, p.stats, false, { legacyGleamXP: true })
    const current = prior(p)
    assert.equal(runs.length, 30)
    for (const [seed, [floor, seconds, xp, frags, counts]] of runs.entries()) {
      const actual = run(seed)
      const corrected = current(seed)
      // Every non-XP metric still agrees with the original 180 dig fixtures.
      assert.deepEqual({ ...corrected, xp: actual.xp }, actual)
      assert.ok(corrected.xp <= actual.xp)
      if (!player(p).gleam) close(corrected.xp, xp, 1e-6)
      assert.equal(actual.floor, floor)
      assert.equal(actual.seconds, seconds)
      close(actual.xp, xp, 1e-6)
      frags.forEach((f, k) => close(actual.frags[k], f))
      blockIDs.forEach((id, j) => assert.equal(actual.counts[j], counts[id] || 0))
    }
  })
}

test('Block Bonker uses the saved record and stops scaling at 100', () => {
  const p = blank()
  Object.assign(p.ext, { bonker: 1 })
  p.record = 40
  assert.equal(player(p).stamina, 140)
  p.record = 137
  assert.equal(player(p).stamina, 200)
  assert.equal(player(p).damage, 20)
})

test('Obelisk thresholds are independent. Founder starts at tier 5', () => {
  const p = blank()
  p.ext.obelisk = 37
  p.ext.founder = 4
  assert.equal(player(p).frag, 1)
  p.ext.obelisk = 38
  assert.equal(player(p).frag, 1.05)
  p.ext.obelisk = 65
  assert.equal(player(p).lootChance, 0)
  p.ext.obelisk = 66
  assert.equal(player(p).lootChance, 0.02)
  p.ext.founder = 5
  assert.equal(player(p).frag, 1.09)
})

test('Scripted floors change block availability', () => {
  assert.deepEqual(blockRange(12, 1), [36, 49])
  assert.deepEqual(blockRange(12, 2), [36, 49])
  assert.deepEqual(blockRange(26, 2), [141, Infinity])
  assert.equal(blockRange(26, 1), null)
  assert.equal(blockRange(6, 0), null)
})

test('Game JSON never imports main mining level or carries over example stats', () => {
  const s = { obelisk_level: 62, current_floor: 77, experience_multi: 1e55, game_speed_multi: 3 }
  const first = parseSave(JSON.stringify({ version: 'v2.2.66', stats: s }), demo())
  assert.equal(first.record, 1)
  assert.deepEqual(first.stats, blank().stats)
  assert.deepEqual(first.from, ['obelisk'])
  const game = { ...demo(), source: 'Manual' }
  const next = parseSave(JSON.stringify({ stats: s }), game)
  assert.equal(first.ext.obelisk, 62)
  assert.equal(next.ext.obelisk, 66)
  assert.equal(next.priorObelisk, 62)
  assert.equal(next.ext.chests, game.ext.chests)
  assert.equal(next.record, game.record)
  assert.deepEqual(next.stats, game.stats)
  assert.deepEqual(next.cards, game.cards)
  assert.deepEqual(next.up, game.up)
  assert.ok(!('experience_multi' in next.ext))
  assert.equal(game.ext.obelisk, 66)
  assert.equal(game.priorObelisk, undefined)
})

test('Array slots, tribute, W4 and external infernal multiplier are applied once', () => {
  const at = (i, n) => Object.assign(Array(i + 1).fill(0), { [i]: n })
  const stats = {
    idols_array: at(34, 100),
    stars_star_level_array: at(19, 13),
    skill_tree_nodes_array: at(47, 1),
    pet_quest_array: at(11, 4),
    pet_skin_set_b_array: at(11, 1),
    fishing_legendary_tribute_levels_array: at(6, 3),
    world_4_quest_progress: 22,
    infernal_card_multi: 1.3,
  }
  stats.idols_array[24] = 400
  for (let i = 0; i < 9; i++) stats['statue_' + i + '_set3'] = i > 5 ? 2 : 1
  const p = parseSave(JSON.stringify({ stats }))
  assert.equal(p.ext.geoduck, 1)
  assert.equal(p.ext.chests, 0)
  assert.equal(p.ext.dino, 4)
  assert.equal(p.ext.axolotl, -1)
  assert.equal(p.ext.hestia, 400)
  assert.equal(p.ext.hades, 100)
  assert.equal(p.ext.quest22, 1)
  assert.equal(p.ext.gilded, 3)
  assert.equal(p.ext.kromak, 1)
  assert.equal(p.ext.bonker, 0)
  assert.equal(p.ext.avada, 1)
  assert.equal(infernal(p), 1.3)
  p.ext.infernalMulti = 0
  p.asc = 1
  close(infernal(p), 1.0045 * 1.0325 * 1.03 * 1.02)
})

test('Backup round-trip and legacy profile retain the build', () => {
  const saved = demo()
  const p = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: saved }))
  assert.deepEqual(player(p), player(saved))
  const old = parseSave(
    JSON.stringify({
      settings: { arch_level: 30, current_max_floor: 19 },
      base_stats: { Str: 11, Agi: 19 },
      upgrade_levels: { 9: 4 },
    }),
  )
  assert.deepEqual(old.stats, [11, 19, 0, 0, 0, 0, 0])
  assert.equal(old.up[9], 4)
})

test('Reject incomplete, over-budget, locked, nonnumeric and unrelated inputs', () => {
  for (const raw of [
    '{',
    '{}',
    '{"stats":{"current_floor":30}}',
    '{"stats":{"idols_array":"123"}}',
    '{"stats":{"obelisk_level":-2}}',
    '{"stats":{"obelisk_level":1e999}}',
  ]) {
    assert.throws(() => parseSave(raw))
  }
  for (const extra of [
    { stats: [1, 1, 0, 0, 0, 0, 0] },
    { level: '10' },
    { up: { 12: 1 } },
    { cards: { div1: 2 } },
    { cards: [] },
  ]) {
    assert.throws(() =>
      parseSave(JSON.stringify({ format: 'iom-tools/1', profile: { ...blank(), ...extra } })),
    )
  }
})

test('All generated splits respect caps, point budgets and unlocks', () => {
  let state = 1
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32
  for (const { profile: p } of cases) {
    const rows = generate(p, 60, random)
    assert.equal(rows.length, new Set(rows.map((v) => v.join())).size)
    assert.deepEqual(rows[0], p.stats)
    for (const stats of rows.slice(1)) {
      assert.equal(sum(stats), Math.min(budget(p), sum(caps(p))))
      validate({ ...p, stats })
    }
  }
})

test('Push scores mean depth per run and farming scores rewards per minute', () => {
  const p = demo(),
    run = prepare(p,p.stats,true),
    rows = Array.from({ length: 15 }, (_, i) => run(i))
  const minutes = sum(rows.map((r) => r.seconds)) / 60
  const targets = [
    [{ kind: 'push' }, sum(rows.map((r) => r.floor)) / rows.length],
    [{ kind: 'xp' }, sum(rows.map((r) => r.xp)) / minutes],
    [{ kind: 'frag', index: 5 }, sum(rows.map((r) => r.frags[5])) / minutes],
    [{ kind: 'block', index: 12 }, sum(rows.map((r) => r.counts[12])) / minutes],
  ]
  for (const [goal, expected] of targets) {
    assert.ok(expected > 0)
    close(measure(p, p.stats, goal, 0, rows.length).score, expected)
  }
})

test('Floor push averages every run, including shallow runs, without a cutoff', () => {
  const { profile, runs } = cases[2]
  const batch = prepare(profile,profile.stats,true)
  const floors = runs.map((_, seed) => batch(seed).floor)
  const expected = sum(floors) / floors.length
  assert.ok(expected < Math.max(...floors))
  for (const goal of [{ kind: 'push' }, { kind: 'push', floor: 999 }]) {
    const r = measure(profile, profile.stats, goal, 0, floors.length, true)
    assert.deepEqual(r.units, floors)
    assert.equal(r.score, expected)
    assert.equal(r.score, r.avg)
    assert.equal(r.peak, Math.max(...floors))
  }
})

test('Push comparisons reward consistent extra depth and reject ties or isolated peaks', () => {
  const result = (units) => ({ n: units.length, units, score: sum(units) / units.length })
  const a = result(Array(20).fill(80))
  const sparse = result(a.units.map((v, i) => v + (i < 4 ? 3 : 0)))
  const steady = result(a.units.map((v) => v + 2))
  assert.equal(compare(a, a, 'push').better, false)
  assert.equal(compare(a, sparse, 'push').better, false)
  assert.deepEqual(compare(a, steady, 'push'), { delta: 2, margin: 0, better: true })
})

test('Each goal searches in four stages, is repeatable and verifies fresh seeds', () => {
  const profile = cases[1].profile
  for (const goal of [
    { kind: 'push' },
    { kind: 'xp' },
    { kind: 'frag', index: 1 },
    { kind: 'block', index: 1 },
  ]) {
    const args = { goal, profile, mode: 'quick', seed: 407 }
    const frames = []
    const r = optimize(args, (f) => frames.push(f))
    assert.deepEqual(r, optimize(args))
    assert.deepEqual([...new Set(frames.map((x) => x.stage))], [0, 1, 2, 3])
    assert.equal(frames.at(-1).runs, r.runs)
    assert.equal(r.current.n, 120)
    if (goal.kind === 'push' || goal.kind === 'xp') {
      const metric = goal.kind === 'push' ? 'avg' : 'xp'
      for (const row of [r.current, r.pick, ...r.shortlist]) assert.equal(row.score, row[metric])
      for (const frame of frames) {
        if (frame.leader) assert.equal(frame.leader.score, frame.leader[metric])
      }
      assert.equal(r.shortlist[0][metric], Math.max(...r.shortlist.map((row) => row[metric])))
    }
    assert.equal(r.pick.score, measure(profile, r.pick.stats, goal, 300407, 120).score)
    validate({ ...profile, stats: r.pick.stats })
  }
  assert.throws(() => optimize({ goal: { kind: 'block', index: 26 }, profile, mode: 'quick', seed: 1 }))
})

for (const asc of [1, 2]) {
  test('Ascension ' + asc + ' keeps the OB66 floor in legacy saves and direct simulations', () => {
    const original = cases[asc * 2].profile
    const corrected = validate(original)
    assert.equal(original.ext.obelisk, 0)
    assert.equal(corrected.ext.obelisk, 66)
    assert.equal(corrected.ext.founder, 0)
    const at66 = structuredClone(original)
    at66.ext.obelisk = 66
    const fromOld = prepare(original),
      explicit = prepare(at66)
    for (let seed = 0; seed < 30; seed++) assert.deepEqual(fromOld(seed), explicit(seed))
    const profile = parseSave(
      JSON.stringify({
        settings: {
          asc1_unlocked: true,
          asc2_unlocked: asc === 2,
          arch_level: 73,
          current_max_floor: 81,
        },
        base_stats: {},
        external_levels: { 28: 12 },
      }),
    )
    assert.equal(profile.asc, asc)
    assert.equal(profile.ext.obelisk, 66)
    const normal = validate({ ...blank(), asc })
    assert.equal(player(normal).frag, 1.05)
    assert.equal(player(normal).lootChance, 0.02)
    assert.deepEqual(validate(normal), normal)
  })
}

test('Claim settings require eligibility, survive backups and never grant Founder benefits', () => {
  const p = blank()
  Object.assign(p.ext, { ob38Claim: 1, ob66Claim: 1, obelisk: 37 })
  assert.equal(player(p).frag, 1)
  assert.equal(player(p).lootChance, 0)
  p.asc = 2
  p.ext.ob38Claim = 2
  const copy = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: validate(p) }))
  assert.equal(player(copy).frag, 1)
  assert.equal(player(copy).lootChance, 0.02)
  assert.equal(copy.ext.founder, 0)
  const reverted = validate({ ...copy, asc: 0 })
  assert.equal(reverted.ext.obelisk, 37)
  assert.equal(reverted.priorObelisk, undefined)
  const updated = parseSave('{"stats":{"obelisk_level":72}}', copy)
  assert.equal(updated.ext.obelisk, 72)
  assert.equal(updated.priorObelisk, undefined)
  assert.equal(updated.ext.ob38Claim, 2)
  Object.assign(updated.ext, { ob38Claim: 1, ob66Claim: 2 })
  assert.equal(player(updated).frag, 1.05)
  assert.equal(player(updated).lootChance, 0)
  for (const [key, value] of [
    ['ob38Claim', 3],
    ['ob66Claim', 1.5],
    ['obelisk', -1],
    ['obelisk', 1.5],
  ])
    assert.throws(() => validate({ ...updated, ext: { ...updated.ext, [key]: value } }))
  assert.equal(demo().ext.obelisk, 66)
})

test('Diggy unlock, spell level and potency multiply once, before rounding', () => {
  for (const perception of [0, 10, 20]) {
    const p = { ...blank(), asc: 2, level: 90, stats: [0, 0, perception, 0, 0, 0, 0] }
    Object.assign(p.ext, { founder: 9, archBundle: 1, dc14: 1, chests: 120, geoduck: 1 })
    const baseline = player(p)
    for (const [level, potency, bonus] of [
      [0, 0, 0.15],
      [10, 0, 0.225],
      [0, 5, 0.1875],
      [10, 5, 0.28125],
      [50, 10, 0.7875],
    ]) {
      Object.assign(p.ext, { diggyUnlocked: 1, diggyLevel: level, diggyPotency: potency })
      close(diggyPassive(p.ext), bonus)
      const base = (1 + 0.04 * perception) * 1.3 * 1.25 * 1.1 * 1.05 * 1.0675
      assert.deepEqual(player(p), { ...baseline, frag: +(base * (1 + bonus)).toFixed(2) })
      p.ext.diggyUnlocked = 0
      assert.deepEqual(player(p), baseline)
    }
  }
})

test('Old saves stay locked. Current saves retain Diggy through game refreshes and backups', () => {
  const p = blank()
  const initial = player(p)
  for (const k of ['diggyUnlocked', 'diggyLevel', 'diggyPotency']) delete p.ext[k]
  assert.deepEqual(player(p), initial)
  assert.deepEqual(validate(p).ext, blank().ext)
  const spell = { diggyUnlocked: 1, diggyLevel: 10, diggyPotency: 5 }
  Object.assign(p.ext, spell)
  const restored = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  const refreshed = parseSave(JSON.stringify({ stats: { obelisk_level: 72 } }), restored)
  for (const [key, value] of Object.entries(spell)) {
    assert.equal(refreshed.ext[key], value)
    assert.ok(!refreshed.from.includes(key))
  }
  for (const [key, bad] of [
    ['diggyUnlocked', 2],
    ['diggyLevel', -1],
    ['diggyLevel', 51],
    ['diggyLevel', 0.25],
    ['diggyPotency', 11],
    ['diggyPotency', '4'],
    ['diggyPotency', Infinity],
  ]) {
    assert.throws(() => validate({ ...p, ext: { ...p.ext, [key]: bad } }))
  }
})
