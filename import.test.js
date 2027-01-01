import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo, parseSave, validate } from './profile.js'
import { available } from './infer.js'
import { player, upCap, infernal } from './player.js'
import { solveImport, bonusKeys, minimumAscension, resetProgress, savedAnswers } from './joint.js'
import {
  combineRows,
  upgradeRows,
  mergeScans,
  scanScope,
  hiddenMaxProposal,
  hiddenLevels,
  hiddenConstraints,
  applyHidden,
  clearHidden,
  listEvidence,
} from './upgrade-reader.js'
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

test('Stale Divinity and Hestia surface together without rejecting a valid Enrage screenshot', () => {
  const p = { ...blank(), level: 75, record: 120, asc: 2, stats: [0, 0, 0, 0, 0, 13, 0] }
  const known = { 5: 25, 20: 25, 21: 20, 34: 5, 37: 20, 42: 1, 45: 1 }
  const next = {
    ...p,
    up: known,
    ext: { ...p.ext, hestia: 200 },
    stats: [0, 0, 0, 0, 0, 14, 0],
  }
  const a = player(next)
  const obs = { superCrit: 57.75, frag: a.frag, critMult: a.rageCrit, damage: a.rageDamage }
  const options = { known, unknown: ['rage'] }
  const result = solveImport(p, obs, options)
  assert.deepEqual(result.conflicts, ['superCrit', 'frag'])
  assert.equal(result.conflictHints.superCrit.max, 54.75)
  assert.equal(result.conflictHints.frag.max, player({ ...p, up: known }).frag)
  assert.equal(result.draft, undefined)
  assert.equal(p.stats[5], 13)
  assert.equal(p.ext.hestia, 0)
  const retry = solveImport(next, obs, options)
  assert.deepEqual(retry.conflicts, [])
  assert.equal(retry.rage, true)
  assert.equal(retry.inferredBonuses.rage, 1)
})

test('A missing bonus keeps its full range during conflict review', () => {
  const p = blank()
  p.ext.geoduck = 1
  const known = { 5: 0 }
  const r = solveImport(p, { frag: 1.5, superCrit: 99 }, { known, unknown: ['chests'] })
  assert.deepEqual(r.conflicts, ['superCrit'])
  assert.equal(r.conflictHints.frag, undefined)
  const retry = solveImport(p, { frag: 1.5, superCrit: 0 }, { known, unknown: ['chests'] })
  assert.equal(retry.question.field, 'chests')
  assert.ok(retry.question.values.includes(200))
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
  assert.match(recordComparison(115, { ...build, wins: 0 }), /Tied record.*No hits.*0 of 80 digs/)
  assert.match(recordComparison(120, { ...build, wins: 0 }), /-5 vs record.*No hits.*0 of 80 digs/)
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

test('A repeated crop counts once, while conflicting and unlabeled rows still need review', () => {
  const row = { id: 54, cap: 50, level: 12 }
  const changed = { ...row, level: 13 }
  const unknown = { ...row, id: null }
  assert.deepEqual(mergeScans([row, { ...row }, changed, unknown, unknown]), [
    row,
    changed,
    unknown,
    unknown,
  ])
})

test('A complete hidden list can offer compatible caps without changing the draft', () => {
  const p = { ...blank(), level: 6, record: 6 }
  const obs = { crit: 6.25 }
  const known = { 14: 0, 15: 0 }
  const result = solveImport(p, obs, { known })
  const draft = structuredClone(result.draft)
  const coverage = { hidden: true, shots: 2, complete: true, scope: scanScope(p) }
  const info = { rows: known, coverage }
  const caps = hiddenMaxProposal(result, info, obs)
  assert.deepEqual(caps, { 3: 10, 4: 10, 5: 10, 8: 3, 9: 25, 10: 25, 11: 25, 16: 10 })
  assert.deepEqual(result.draft, draft)
  assert.deepEqual(result.inferred, [13])
  for (const changes of [
    { complete: false },
    { hidden: false },
    { shots: 0 },
    { skipped: 1 },
    { unread: 1 },
    { scope: '2/60/10' },
  ])
    assert.equal(
      hiddenMaxProposal(result, { ...info, coverage: { ...coverage, ...changes } }, obs),
      null,
    )
  assert.equal(hiddenMaxProposal(result, { ...info, rows: {} }, obs), null)
  assert.equal(hiddenMaxProposal(result, info, {}), null)
  const saved = solveImport({ ...p, up: { 10: 3 } }, obs, { known })
  assert.equal(hiddenMaxProposal(saved, info, obs)[10], undefined)
})

test('A partial or contradictory hidden list cannot max the rest', () => {
  const p = { ...blank(), level: 6, record: 6 }
  const info = {
    rows: { 14: 0 },
    coverage: { hidden: true, shots: 1, complete: true, scope: scanScope(p) },
  }
  for (const obs of [{ crit: 0 }, { damage: 20 }, { damage: 51 }]) {
    const result = solveImport(p, obs, { known: info.rows })
    // At 51 damage each individual cap is possible, but taking both gives 75.
    if (obs.damage === 51) {
      assert.ok(result.domains[9].includes(25))
      assert.ok(result.domains[15].includes(20))
    }
    assert.equal(hiddenMaxProposal(result, info, obs), null)
  }
})

// Synthetic strokes at normalized screen width. No player images are used.
function fixture(rank, marker = false) {
  const image = new Uint8ClampedArray(709 * 250 * 4)
  const ink = (x, y, w, h, c = [245, 245, 245]) => {
    for (let i = y; i < y + h; i++)
      for (let j = x; j < x + w; j++) image.set([...c, 255], 4 * (709 * i + j))
  }
  ink(183, 69, 74, 13)
  ink(273, 69, 64, 13)
  ink(360, 69, 66, 13)
  const c = rank === 20 ? [10, 179, 37] : [247, 247, 247]
  const draw = (cx, char) => {
    const x = cx - 4,
      y = 60
    ink(x, y, 9, 2, c)
    ink(x, y + 14, 9, 2, c)
    ink(x + 7, y, 2, 8, c)
    ink(x, y + 8, 2, 8, c)
    if (char === '2') ink(x, y + 7, 9, 2, c)
    else {
      ink(x, y, 2, 8, c)
      ink(x + 7, y + 8, 2, 8, c)
    }
  }
  if (rank !== null) {
    if (rank === 20) draw(566, '2')
    draw(579, '0')
    ink(592, 57, 2, 22, c)
    draw(606, '2')
    draw(619, '0')
  }
  if (marker) {
    ink(536, 96, 110, 70, [5, 124, 12])
    for (const x of [575, 587, 599]) ink(x, 126, 9, 15)
  }
  return image
}

test('Green MAX candidates require identification. A visible fraction beats the button color', () => {
  const p = { ...blank(), record: 10 }
  const row = (rank, green) => upgradeRows(fixture(rank, green), p)[0]
  assert.equal(row(20, true).level, 20)
  assert.equal(row(0, true).level, 0)
  assert.equal(row(null, false), undefined)
  const candidate = row(null, true)
  assert.equal(candidate.maxButton, true)
  assert.equal(candidate.id, null)
  assert.deepEqual(combineRows(p, [candidate]), {})
})

test('A faint zero in the cap must not turn a rank ending in 4 into a 6', () => {
  const p = { ...blank(), level: 75, record: 120, asc: 2 }
  const image = new Uint8ClampedArray(709 * 180 * 4)
  function bar(x, y, w, h, v = 220) {
    for (let i = y; i < y + h; i++)
      for (let j = x; j < x + w; j++) image.set([v, v, v, 255], 4 * (709 * i + j))
  }
  function words(y, lengths) {
    let x = 143
    for (const n of lengths) {
      const w = Math.round(n * 12.62) - 3
      bar(x, y, w, 15)
      x += w + 16
    }
  }
  function four(x) {
    bar(x + 2, 60, 2, 6)
    bar(x + 1, 64, 2, 5)
    bar(x, 68, 2, 4)
    bar(x, 70, 8, 2)
    bar(x + 5, 66, 2, 10)
  }
  words(69, [5, 4, 6, 7])
  words(94, [3, 3, 4, 3])
  bar(562, 60, 9, 2)
  bar(569, 60, 2, 8)
  bar(562, 67, 9, 2)
  bar(562, 68, 2, 8)
  bar(562, 74, 9, 2)
  four(576)
  bar(580, 72, 1, 4, 90) // Soft shadow just left of the stem
  bar(592, 57, 2, 19)
  four(602)
  bar(614, 60, 8, 2)
  bar(614, 74, 8, 2)
  bar(614, 60, 2, 16)
  bar(620, 60, 2, 16, 105) // Dim right edge on the zero
  assert.deepEqual(combineRows(p, upgradeRows(image, p)), { 53: 24 })
  bar(576, 60, 8, 16, 0)
  bar(576, 60, 8, 2)
  bar(576, 60, 2, 16)
  bar(576, 67, 8, 2)
  bar(582, 67, 2, 9)
  bar(576, 74, 8, 2)
  assert.deepEqual(combineRows(p, upgradeRows(image, p)), { 53: 26 })
})

test('A five-letter Maxed marker needs a complete unambiguous label for a suggested cap', () => {
  const p = { ...blank(), asc: 2, level: 60, record: 180 }
  function panel(second) {
    const image = fixture(null)
    image.fill(0)
    const bar = (x, y, width, height, rgb = [245, 245, 245]) => {
      for (let v = y; v < y + height; v++)
        for (let u = x; u < x + width; u++) image.set([...rgb, 255], 4 * (709 * v + u))
    }
    const words = (y, lengths) => {
      let x = 144
      for (const n of lengths) {
        const width = Math.round(n * 12.62) - 3
        bar(x, y, width, 15)
        x += width + 16
      }
    }
    words(70, [8, 5, 5])
    words(95, second)
    bar(536, 91, 110, 70, [5, 124, 12])
    for (const x of [563, 576, 589, 602, 615]) bar(x, 121, 8, 15)
    return upgradeRows(image, p)
  }
  // Two Strength buffs have identical first lines but different effects.
  const [first] = panel([4, 6, 5, 6, 5])
  const [other] = panel([6, 4, 4, 6, 3])
  const [unknown] = panel([])
  assert.equal(first.id, 25)
  assert.equal(first.level, 5)
  assert.equal(other.id, 47)
  assert.equal(other.level, 1)
  assert.equal(unknown.id, null)
  assert.equal(unknown.level, null)
  assert.equal(unknown.maxButton, true)
})


test('A complete unmaxed list constrains the whole build before stat inference', () => {
  const rows = { 27: 20, 46: 24, 53: 29, 54: 26, 55: 8 }
  const p = { ...blank(), level: 97, record: 152, asc: 2, up: { ...rows }, pending: [3, 8] }
  const info = { rows, coverage: { hidden: true, complete: true, shots: 1, scope: scanScope(p) } }
  const before = structuredClone(p)
  applyHidden(p, info)
  assert.deepEqual(p.pending, [])
  assert.equal(Object.keys(p.up).length, 51)
  assert.equal(Object.keys(hiddenConstraints(p, info)).length, 46)
  assert.deepEqual([p.up[3], p.up[4], p.up[5]], [50, 25, 25])
  for (const k of available(p)) assert.equal(p.up[k], rows[k] ?? upCap(p, k))
  const known = { ...rows, ...hiddenConstraints(p, info) }
  const r = solveImport(p, { gleamMult: 5.16 }, { known })
  assert.deepEqual(r.pending, [])
  assert.deepEqual(r.draft.up, p.up)
  assert.deepEqual(hiddenConstraints({ ...p, level: 98 }, info), {})
  clearHidden(p, info)
  assert.deepEqual(p, before)
})

test('Top through a fragment row fills only omitted gems, with caps for this level', () => {
  for (const asc of [0, 1, 2]) for (const level of [1, 18, 25, 97]) {
    const p = { ...blank(), level, record: 95, asc }
    const c = { hidden: true, shots: 1, top: true, scope: scanScope(p) }
    const a = Math.min(50, level + 4), b = Math.min(25, level + 4)
    assert.deepEqual(hiddenLevels(p, { 11: 2 }, c), { 3: a, 4: b, 5: b })
    assert.deepEqual(hiddenLevels(p, { 4: 0, 11: 2 }, c), { 3: a, 5: b })
    assert.deepEqual(hiddenLevels(p, { 3: 1 }, c), {})
    assert.deepEqual(hiddenLevels(p, { 11: 2 }, { ...c, top: false }), {})
  }
})

test('No hidden ranks from missing coverage, unread rows, MAX rows or locked upgrades', () => {
  const p = { ...blank(), level: 6, record: 6 }
  const c = { hidden: true, shots: 1, complete: true, scope: scanScope(p) }
  for (const patch of [{ skipped: 1 }, { gap: true }, { hidden: false }, { unread: 1 },
    { scope: '1/6/6' }, { complete: false }, { shots: 0 }])
    assert.deepEqual(hiddenLevels(p, { 11: 1 }, { ...c, ...patch }), {})
  for (const rows of [{}, { 11: 25 }, { 11: -1 }, { 12: 0 }, { 54: 0 }, { 11: null }])
    assert.deepEqual(hiddenLevels(p, rows, c), {})
  const result = hiddenLevels(p, { 11: 1 }, c)
  assert.equal(result[45], undefined)
  assert.equal(result[12], undefined)
})

test('A changed or removed capture restores earlier ranks and preserves manual edits', () => {
  const p = { ...blank(), level: 9, record: 13, up: { 3: 0, 4: 2, 11: 1 }, pending: [3] }
  const rows = { 11: 1 }
  const info = { rows, coverage: { hidden: true, top: true, shots: 1, scope: scanScope(p) } }
  applyHidden(p, info)
  p.up[4] = 6
  assert.deepEqual(hiddenConstraints(p, info), { 3: 13, 5: 13 })
  clearHidden(p, info)
  assert.deepEqual(p.up, { 3: 0, 4: 6, 11: 1 })
  assert.deepEqual(p.pending, [3])
})

test('A clipped or interrupted list never gets the full-list recommendation', () => {
  const p = { ...blank(), asc: 2, record: 152, level: 97 }
  const image = new Uint8ClampedArray(709 * 1536 * 4)
  const rows = [27, 46, 53, 54, 55].map((id, i) => ({ id, y: 367 + i * 162 }))
  assert.equal(listEvidence(image, rows, p).whole, true)
  assert.equal(listEvidence(image, rows.slice(0, -1), p).whole, false)
  assert.equal(listEvidence(image, rows.filter(r => r.id !== 46), p).gap, true)
  assert.equal(listEvidence(image, rows.map(r => ({ ...r, y: r.y - 120 })), p).whole, false)
  for (let y = 295; y < 319; y++) image[4 * (709 * y + 54)] = 146
  assert.equal(listEvidence(image, rows, p).whole, false)
})

test('Old saves default new Infernal sources to zero and an imported total takes precedence', () => {
  const legacy = blank()
  delete legacy.ext.arcanaInfernal
  delete legacy.ext.bh29
  const current = validate(legacy)
  assert.equal(current.ext.arcanaInfernal, 0)
  assert.equal(current.ext.bh29, 0)
  const load = (profile) => parseSave(JSON.stringify({format:'iom-tools/1', profile}))
  assert.equal(infernal(load(legacy)), 1)
  Object.assign(current.ext, { arcanaInfernal: 10, bh29: 1, infernalMulti: 1.35 })
  assert.equal(infernal(load(current)), 1.35)
  const profile = { ...current, ext: { arcanaInfernal: 12 } }
  const next = parseSave(JSON.stringify({format:'iom-tools/progress-1', profile}), load(current))
  assert.equal(next.ext.infernalMulti, 0)
  assert.equal(infernal(next), (1 + 12 * 0.00555) * 1.05)
  assert.throws(() => load({...current, ext:{...current.ext, arcanaInfernal:1.5}}))
  assert.throws(() => load({...current, ext:{...current.ext, bh29:2}}))
})

test('A0 Geoduck inference includes counts above the Ascension I cap', () => {
  const p = blank()
  Object.assign(p.ext, {chests:429, geoduck:1})
  const obs = {frag:player(p).frag}
  p.ext.chests = 0
  const result = solveImport(p, obs, {unknown:['chests'], known:{5:0}})
  assert.ok(result.question.values.includes(429))
  assert.equal(result.question.cap, null)
})

test('A1 accepts card-based Gleaming, including when the screenshot supplies the only reading', () => {
  for (const id of ['myth1', 'div2']) {
    const p = { ...blank(), asc:1, cards:{[id]:4} }
    p.ext.totalInf = 1
    const gleam = +(player(p).gleam * 100).toFixed(2)
    assert.ok(gleam > 0)
    assert.equal(minimumAscension(p.cards, {gleam}), 1)
    assert.equal(minimumAscension(p.cards, {gleam, gleamMult:3.1}), 2)
    assert.deepEqual(solveImport(p, {gleam}).conflicts, [])
    assert.deepEqual(solveImport(p, {gleam:gleam+1}).conflicts, ['gleam'])
  }
  assert.equal(minimumAscension({}, {gleam:1}), 2)
})

test('Loot Mod gain can identify Ascension Bundle while Gold alone cannot', () => {
  const p = blank()
  const known = {16:0}
  const r = solveImport(p, {lootMod:2.2}, {unknown:['ascBundle'], known})
  assert.equal(r.inferredBonuses.ascBundle, 1)
  const g = solveImport(p, {gold:0}, {unknown:['ascBundle']})
  assert.equal(g.inferredBonuses.ascBundle, undefined)
})
