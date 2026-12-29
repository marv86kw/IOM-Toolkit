import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo } from './profile.js'
import { available } from './infer.js'
import { player } from './player.js'
import { solveImport, bonusKeys, minimumAscension, resetProgress, savedAnswers } from './joint.js'
import { combineRows } from './upgrade-reader.js'
import { correctionItems } from './review-ui.js'
import { cleanCorrections } from './corrections.js'
import { recordComparison } from './projections.js'

test('Adaptive checks separate linked levels and keep zero as evidence', () => {
  const p = { ...blank(), level: 6, record: 6 }
  const first = solveImport(p, { damage: 14 })
  assert.equal(first.order[0], 9)
  assert.deepEqual(first.domains[9], [0, 2, 4])
  const next = solveImport(p, { damage: 14 }, { known: { 9: 0 } })
  assert.equal(next.draft.up[15], 2)
  assert.ok(next.inferred.includes(15))
  assert.deepEqual(next.confirmed, [9])
  assert.ok(!next.order.includes(15))
  assert.deepEqual(p.up, {})
  assert.deepEqual(solveImport(p, { damage: 14 }, { known: { 9: 4, 15: 2 } }).conflicts, ['damage'])
})

test('Only infer bonuses supported by evidence and preserve manual answers', () => {
  const p = blank()
  p.ext.archBundle = 1
  const result = solveImport(p, { critMult: player(p).critMult }, { unknown: bonusKeys })
  assert.deepEqual(result.inferredBonuses, { rage: 0 })
  assert.equal(result.draft.ext.archBundle, 1)
  assert.deepEqual(solveImport(p, { frag: 1 }, { unknown: [], known: { 5: 0 } }).conflicts, [
    'frag',
  ])
})

test('Joint inference preserves rounded alternatives and uses the full fragment product with Diggy', () => {
  const target = demo()
  target.cards = { epic1: 4 }
  Object.assign(target.ext, {
    totalInf: 222,
    founder: 9,
    geoduck: 1,
    chests: 113,
    dc14: 1,
    archBundle: 1,
    diggyUnlocked: 1,
    diggyLevel: 3,
    diggyPotency: 2,
  })
  const a = player(target)
  const obs = {
    goldMult: a.goldMult,
    critMult: a.rageCrit,
    frag: a.frag,
    damage: a.rageDamage,
    auto: a.auto * 100,
    lootChance: a.lootChance * 100,
  }
  const p = structuredClone(target)
  Object.assign(p.ext, { totalInf: 1, founder: 0, chests: 0, dc14: 0, archBundle: 0 })
  const known = Object.fromEntries(available(p).map((k) => [k, target.up[k] || 0]))
  const unknown = [...bonusKeys],
    cache = new Map()
  let r = solveImport(p, obs, { known, unknown }, cache)
  assert.equal(r.question.field, 'chests')
  while (r.question) {
    const { field, values } = r.question
    assert.ok(unknown.includes(field))
    assert.ok(values.includes(target.ext[field]))
    p.ext[field] = target.ext[field]
    unknown.splice(unknown.indexOf(field), 1)
    r = solveImport(p, obs, { known, unknown }, cache)
  }
  assert.deepEqual(r.conflicts, [])
  assert.equal(r.rage, true)
  for (const k of ['founder', 'totalInf', 'dc14', 'archBundle', 'chests'])
    assert.equal(r.draft.ext[k], target.ext[k])
  assert.equal(r.inferredBonuses.founder, 9)
  assert.equal(player(r.draft).frag, obs.frag)
  const different = solveImport(p, { ...obs, damage: 1 }, { known, unknown }, cache)
  assert.ok(different.conflicts.length)
})

test('An unknown Infernal total or capped chest count requires confirmation', () => {
  const p = { ...blank(), level: 6, asc: 1, cards: { leg1: 4 } }
  Object.assign(p.ext, { totalInf: 3, chests: 459, geoduck: 1 })
  const obs = { frag: player(p).frag }
  assert.deepEqual(solveImport(p, obs, { unknown: ['totalInf'] }).question, {
    field: 'totalInf',
    min: 1,
  })
  const q = solveImport(p, obs, { unknown: ['chests'], known: { 5: 0 } }).question
  // Two values below the cap round to the displayed value too.
  assert.deepEqual(q, { field: 'chests', values: [198, 199, 200], cap: 200 })
})

test('Use only saved levels still possible in the same progression, including an explicit zero', () => {
  const p = { ...blank(), level: 10, asc: 1 }
  const prior = { ...p, level: 9, up: { 3: 0, 4: 1, 5: 1, 9: 2 }, pending: [4] }
  const domains = { 3: [0, 1], 4: [1, 2], 5: [0, 2], 9: [0, 2] }
  assert.deepEqual(savedAnswers(p, prior, domains, { 9: 0 }), { 3: 0 })
  for (const next of [
    { ...p, asc: 2 },
    { ...p, level: 8 },
  ])
    assert.deepEqual(savedAnswers(next, prior, domains, {}), {})
  assert.equal(minimumAscension({}, { gleam: 0, gleamMult: 3 }), 0)
  assert.equal(minimumAscension({ rare4: 2 }, {}), 2)
  prior.ext.founder = 6
  prior.cards = { com1: 2, div2: 4, rare4: 2 }
  resetProgress(prior, 0)
  assert.deepEqual(prior.up, {})
  assert.equal(prior.ext.founder, 6)
  assert.deepEqual(prior.cards, { com1: 2 })
  assert.deepEqual(prior.pending, [])
})

test('Overlapping upgrade screenshots deduplicate without filling other rows', () => {
  const p = { ...blank(), level: 70, record: 90, asc: 2 }
  const a = { id: 54, level: 12, cap: 50 }
  assert.deepEqual(combineRows(p, [a, a, { id: null, cap: 30, level: 7 }]), { 54: 12 })
  assert.throws(() => combineRows(p, [a, { ...a, level: 13 }]), /Different levels/)
  assert.throws(() => combineRows(p, [{ ...a, level: 51 }]), /Check the level/)
  assert.throws(() => combineRows({ ...p, asc: 0 }, [a]), /Check the level/)
  assert.throws(() => combineRows({ ...p, record: 89 }, [a]), /Check the level/)
})

test('Record comparison reports the selected build peak and count without modifying the saved record', () => {
  const build = { peak: 115, wins: 7, n: 80 }
  assert.match(recordComparison(107, build), /107.*115.*\+8 vs record.*8.75%.*7 of 80 digs/)
  assert.match(recordComparison(115, { ...build, wins: 0 }), /Tied record.*0%/)
  assert.match(recordComparison(120, { ...build, wins: 0 }), /-5 vs record/)
})

test('Correction labels exclude skipped readings, bulk actions, raw data and invalid values', () => {
  const p = { ...blank(), level: 6, record: 14, cards: { rare2: 1 }, up: { 15: 1, 9: 2, 10: 1 } }
  const items = correctionItems(
    p,
    { record: 15, damage: 12, stamina: 101 },
    { damage: 14, stamina: 101 },
    { rows: { 10: 1 }, originalRows: { 10: 0 }, originalCards: { rare2: 2 } },
    { 9: [0, 2, 4] },
    new Set(['damage']),
  )
  assert.deepEqual(
    items.map((i) => i.kind),
    ['stat', 'card', 'upgrade', 'choice'],
  )
  const fix = { kind: 'inference', key: '15', before: 2, after: 1, evidence: { damage: 14 } }
  const input = {
    format: 'iom-corrections/1',
    id: crypto.randomUUID(),
    level: 6,
    asc: 0,
    consent: true,
    items: [...items, fix],
  }
  assert.deepEqual(cleanCorrections({ ...input, extra: 'discard' }).items, input.items)
  assert.throws(() => cleanCorrections({ ...input, consent: false }))
  for (const row of [
    { ...fix, after: 500 },
    { ...fix, after: 2 },
    { ...fix, evidence: { notes: 'hello' } },
    { ...fix, key: '54' },
    { ...items.at(-1), choices: [0, 4] },
    { ...items[0], key: 'secret' },
  ])
    assert.throws(() => cleanCorrections({ ...input, items: [row] }))
})
