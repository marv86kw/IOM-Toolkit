import test from 'node:test'
import assert from 'node:assert/strict'
import { checkDraft, levelAnswers } from './setup.js'
import { demo } from './profile.js'
import { player } from './player.js'
import { readings, displayStat, infer } from './infer.js'

test('Wizard checks the exact draft including Enrage and shown precision', () => {
  const p = demo()
  const model = player(p)
  const observed = Object.fromEntries(
    Object.keys(readings).map((k) => [k, +displayStat(model, k, true).toFixed(2)]),
  )
  const correct = checkDraft(p, observed, true)
  assert.equal(correct.compared.length, Object.keys(readings).length - 2)
  assert.deepEqual(correct.differences, [])
  assert.deepEqual(checkDraft(p, observed, false).differences.map((x) => x.key), ['damage', 'critMult'])
  const before = structuredClone(observed)
  p.stats[5] = 0
  p.ext.chests += 30
  const diff = checkDraft(p, observed, true)
  assert.ok(diff.differences.some((x) => x.key === 'superCrit'))
  assert.ok(diff.differences.some((x) => x.key === 'frag'))
  assert.deepEqual(observed, before)
})

test('Blank, excluded and locked fields cannot count as matching', () => {
  const p = demo()
  const observed = { superCrit: undefined, frag: 1, gleam: 0, xp: player(p).xp }
  assert.deepEqual(checkDraft(p, observed, false, new Set(['frag'])), {
    compared: ['xp'], differences: [],
  })
})

test('Multiple wizard answers are read together, including zero, preserving domain gaps', () => {
  const fields = { 9: '0', 15: '2', 18: '' }
  const domains = { 9: [0, 2, 4], 15: [0, 1, 2], 18: [0, 1] }
  const read = () => levelAnswers([9, 15, 18], domains, (k) => fields[k])
  assert.deepEqual(read(), { 9: 0, 15: 2 })
  fields[9] = '1'
  assert.throws(read, /Check/)
  fields[9] = '4'
  const p = demo()
  p.asc = 0
  p.stats = [0, 0, 0, 0, 0, 0, 0]
  p.record = 6
  p.cards = {}
  assert.deepEqual(infer(p, { damage: 14 }, { known: read() }).conflicts, ['damage'])
})
