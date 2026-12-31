import test from 'node:test'
import assert from 'node:assert/strict'
import { packet, sample } from './pilot-data.js'

const shots = [
  ['30000', '100m', '100', '2000'],
  ['20000', '108m', '200', '2200'],
  ['11000', '114m', '310', '2.4k'],
  ['1000', '122m', '410', '2.6k'],
].map(([bank, xp, div, rare]) => ({ bank, xp, div, rare }))
const span = (i, j) => sample(
  { before: shots[i], after: shots[j], sameLevel: true },
  {},
  { mode: 'rabbit', taps: 'none', seconds: null },
)
const parts = [span(0, 1), span(1, 2), span(2, 3)]
const all = span(0, 3)
test('Linked checkpoints and full burn stay reviewable but share one denominator', () => {
  for (const rows of [[all, ...parts], [...parts, all], [parts[1], all, parts[0], parts[2]], [parts[0], all]]) {
    const out = packet({}, rows)
    assert.deepEqual(out.windows, rows)
    const group = out.pooledByCondition[0]
    assert.equal(group.displayed.xp.netBankSeconds, 29000)
    assert.equal(group.displayed.xp.gain, 22000000)
    assert.equal(group.unabbreviated.div.gain, 310)
    assert.equal(group.unabbreviated.rare.gain, 200)
  }
  assert.equal(packet({}, parts).pooledByCondition[0].displayed.div.samples, 3)
})
test('Different balances and different play conditions do not get merged by bank alone', () => {
  const other = structuredClone(parts[0])
  other.rows.div.before = '76'
  const p = packet({}, [all, other, { ...all, mode: 'slow' }])
  assert.equal(p.pooledByCondition.length, 2)
  assert.equal(p.pooledByCondition[0].displayed.div.samples, 2)
})
