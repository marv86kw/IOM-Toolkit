import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewLevels } from './setup.js'
import { blank, demo, parseSave } from './profile.js'
import { player, upCap } from './player.js'
import { infer, displayStat, readings, available } from './infer.js'
import { scanPanel, digit } from './scan.js'

function screen(p, rage = false) {
  const a = player(p)
  return Object.fromEntries(
    Object.keys(readings).map((key) => [key, +displayStat(a, key, rage).toFixed(2)]),
  )
}

test('An early profile can be recovered without assuming that any upgrade is maxed', () => {
  const p = { ...blank(), level: 3, record: 3, stats: [3, 0, 0, 0, 0, 0, 0] }
  const observed = { stamina: 106, damage: 15, armorPen: 1, xp: 1.14, xpChance: 0.1, frag: 1.04 }
  const r = infer(p, observed)
  assert.deepEqual(r.fixed, { 3: 3, 4: 2, 5: 2, 9: 2, 10: 1, 11: 2 })
  assert.deepEqual(r.pending, [8])
  assert.deepEqual(p.up, {})
  const next = infer(p, observed, { known: { 8: 1 } })
  assert.equal(next.fixed[8], 1)
  assert.deepEqual(next.pending, [])
})

test('One additional known upgrade separates identical damage totals', () => {
  const p = { ...blank(), level: 6, record: 6 }
  const r = infer(p, { damage: 14 })
  assert.deepEqual(r.domains[9], [0, 2, 4])
  assert.deepEqual(r.domains[15], [0, 1, 2])
  assert.equal(r.fixed[9], undefined)
  const t = infer(p, { damage: 14 }, { known: { 15: 1 } })
  assert.equal(t.fixed[9], 2)
  assert.equal(t.fixed[15], 1)
  assert.deepEqual(infer(p, { damage: 14 }, { known: { 15: 0 } }).fixed[9], 4)
})

test('Invalid, contradictory or missing readings never produce inferred levels', () => {
  const p = blank()
  assert.throws(() => infer(p, {}))
  assert.throws(() => infer(p, { damage: NaN }))
  assert.throws(() => infer(p, { damage: 20 }, { known: { 9: 26 } }))
  const r = infer(p, { damage: 20, stamina: 99 })
  assert.deepEqual(r.conflicts, ['stamina'])
  assert.deepEqual(r.fixed, {})
  assert.throws(() => scanPanel(new Uint8Array(709 * 1400)))
})

test('Gleaming floor upgrades multiply the base 3× bonus by the level percentage', () => {
  const p = { ...blank(), asc: 2, level: 65, record: 45, up: { 46: 21 } }
  assert.equal(+player(p).gleamMult.toFixed(2), 4.89)
  assert.equal(infer(p, { gleamMult: 4.89 }).fixed[46], 21)
})

test('Predicted domains retain the real levels across progression and temporary Enrage', () => {
  let seed = 487
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
  for (const level of [1, 3, 4, 5, 7, 9, 12, 18, 24, 32, 46, 59, 70, 90, 96]) {
    const p = { ...blank(), level, record: level, asc: level < 32 ? 0 : level < 70 ? 1 : 2 }
    p.stats = [
      Math.ceil(level / 3),
      Math.floor(level / 3),
      Math.min(18, Math.floor(level / 3)),
      0,
      0,
      0,
      0,
    ]
    if (p.asc) p.record=Math.max(level,47)
    for (const k of available(p)) p.up[k] = Math.floor(rand() * (upCap(p, k) + 1))
    if (p.asc) {
      p.ext.totalInf = 118
      p.ext.bonker = 1
      p.cards = { com1: 4, rare1: 4, epic1: 4, leg1: 4 }
    }
    const rage = level % 2 === 1
    const result = infer(p, screen(p, rage), { rage })
    assert.deepEqual(result.conflicts, [])
    for (const k of available(p)) {
      assert.ok(result.domains[k].includes(p.up[k]), 'level ' + level + ' upgrade ' + k)
      if (k in result.fixed) assert.equal(result.fixed[k], p.up[k])
    }
  }
})

test('Incomplete progress updates preserve cards, pool and manual bonuses without copying the demo', () => {
  const prior = { ...demo(), source: 'Manual' }
  prior.ext.founder = 9
  const payload = JSON.stringify({
    format: 'iom-tools/progress-1',
    profile: {
      level: 75,
      asc: 1,
      record: 87,
      stats: [35, 30, 0, 0, 10, 0, 0],
      up: { 9: 20 },
      pending: [8],
      ext: { obelisk: 54 },
    },
  })
  const p = parseSave(payload, prior)
  assert.deepEqual(p.cards, prior.cards)
  assert.equal(p.ext.founder, 9)
  assert.equal(p.ext.obelisk, 66)
  assert.equal(p.priorObelisk, 54)
  assert.equal(p.speed, prior.speed)
  assert.deepEqual(p.pending, [8])
  assert.deepEqual(parseSave(payload, demo()).cards, {})
  const restored = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  assert.deepEqual(restored.pending, [8])
})

test('Stat inference uses the same rewards when switching ascension in the scan form', () => {
  const observed = { frag: 1.05, lootChance: 2 }
  for (const asc of [1, 2]) {
    const p = { ...blank(), asc }
    assert.deepEqual(infer(p, observed).conflicts, [])
    p.ext.ob38Claim = 2
    p.ext.ob66Claim = 2
    assert.deepEqual(infer(p, { frag: 1, lootChance: 0 }).conflicts, [])
    p.ext.ob38Claim = 0
    p.ext.ob66Claim = 0
    p.ext.obelisk = 66
    p.asc = 0
    p.priorObelisk = 0
    assert.deepEqual(infer(p, { frag: 1, lootChance: 0 }).conflicts, [])
  }
})

test('Import review isolates a mismatch, keeps the reading and retries with corrected bonuses', () => {
  const p = blank()
  const observed = { frag: 1.25, damage: 10 }
  const mismatch = reviewLevels(p, observed)
  assert.deepEqual(mismatch.conflicts, ['frag'])
  assert.equal(mismatch.draft, undefined)
  const partial = reviewLevels(p, observed, { skipped: ['frag'] })
  assert.ok(partial.pending.includes(5))
  assert.deepEqual(observed, { frag: 1.25, damage: 10 })
  p.ext.archBundle = 1
  const corrected = reviewLevels(p, observed)
  assert.deepEqual(corrected.conflicts, [])
  assert.equal(corrected.fixed[5], 0)
  assert.ok(corrected.inferred.includes(5))
  assert.deepEqual(p.up, {})
  assert.throws(() => reviewLevels(p, observed, { skipped: ['frag', 'damage'] }))
})

test('Inferred, confirmed and pending levels count each active upgrade once', () => {
  const p = { ...blank(), level: 6, record:6, up: { 3: 2 } }
  const original = structuredClone(p)
  const result = reviewLevels(p, { damage: 14 }, { answers: { 9: 2 } })
  assert.deepEqual(result.confirmed, [9])
  assert.deepEqual(result.inferred, [15])
  assert.equal(result.draft.up[15], 1)
  assert.ok(result.pending.includes(3))
  assert.equal(result.draft.up[3], 2)
  assert.equal(result.draft.up[8], undefined)
  const all = [...result.inferred, ...result.confirmed, ...result.pending].sort((a, b) => a - b)
  assert.deepEqual(all, available(p))
  const keep = reviewLevels(p, { damage: 14 }, { keep: true })
  assert.deepEqual(keep.confirmed, [3])
  assert.deepEqual(keep.domains[9], [0, 2, 4])
  assert.deepEqual(p, original)
  assert.equal(reviewLevels(p, { damage: 14 }, { answers: { 9: 3 } }).draft, undefined)
})

test('Entering the Diggy level and potency resolves a fragment mismatch without discarding the reading', () => {
  const p = { ...blank(), asc: 2, level: 80, stats: [0, 0, 20, 0, 0, 0, 0] }
  const answers = Object.fromEntries(available(p).map((id) => [id, 0]))
  const observed = { frag: 2.42 }
  assert.deepEqual(reviewLevels(p, observed, { answers }).conflicts, ['frag'])
  Object.assign(p.ext, { diggyUnlocked: 1, diggyLevel: 10, diggyPotency: 5 })
  const after = reviewLevels(p, observed, { answers })
  assert.deepEqual(after.conflicts, [])
  assert.equal(player(after.draft).frag, 2.42)
})

test('A percentage at a half-cent boundary accepts either displayed rounding only', () => {
  const p = { ...blank(), asc: 2, level: 50, record: 120, cards: { rare1: 4 } }
  p.ext.infernalMulti = 1.1649998 / 1.042
  p.ext.totalInf = 1
  const known = Object.fromEntries(available(p).map(id => [id, 0]))
  assert.ok(Math.abs(100 * player({ ...p, up: known }).auto - 5.824999) < 1e-8)
  for (const auto of [5.82, 5.83]) assert.deepEqual(infer(p, { auto }, { known }).conflicts, [])
  for (const auto of [5.81, 5.84]) assert.deepEqual(infer(p, { auto }, { known }).conflicts, ['auto'])
})

test('A low-contrast 8 needs both left strokes when it nearly ties with 3', () => {
  const gray = new Uint8Array(709 * 25).fill(80)
  const rows = [
    '0013443100', '0023334200', '0033103310', '0042102410', '0032102310',
    '0033113310', '0014444110', '0024334210', '0033113310', '0041001410',
    '0041101410', '0042112410', '0032112410', '0014444100', '0013443100',
  ]
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) gray[(4 + y) * 709 + 100 + x] = 80 + 37 * Number(row[x])
  })
  assert.equal(digit(gray, 105, 5), '8')
  assert.equal(digit(gray, 105, 5, true), '?')
  for (const y of [3, 8]) gray.fill(80, (5 + y) * 709 + 102, (5 + y) * 709 + 104)
  assert.equal(digit(gray, 105, 5), '3')
})
