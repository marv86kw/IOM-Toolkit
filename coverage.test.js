import test from 'node:test'
import assert from 'node:assert/strict'
import { packet, sample, imported } from './pilot-data.js'
import { demo } from './profile.js'
import { combinedGains, eligible, methods } from './lab-core.js'
import { evaluate } from './accuracy.js'
import { runExperiment } from './experiment.js'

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
test('All replay views ignore nested captures without changing the accepted records', () => {
  const p = demo()
  const base = imported(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  const records = [...parts, all].map((w, i) => ({
    seq: i + 1, date: '2026-01-01', status: 'accepted',
    submission: { profile: { base }, windows: [w] },
  }))
  const copy = structuredClone(records)
  assert.deepEqual(eligible(records).cases.map((c) => c.seconds), [29000])
  assert.deepEqual(runExperiment(records, { n: 1 }).windows.map((w) => w.bank), [29000])
  assert.deepEqual(evaluate(records, 'xp', false).windows.map((w) => w.bank), [29000])
  assert.deepEqual(records, copy)
  records.at(-1).submission.profile = { base: { kind: 'game' } }
  assert.deepEqual(eligible(records).cases.map((c) => c.seconds), [10000, 9000, 10000])
})
test('The pooled comparison uses paired totals, with the same precision filter for both metrics', () => {
  const field = (actual, approx = false) => ({
    actual, approx, sim: Object.fromEntries(methods.map((m) => [m, actual * 1.25])),
  })
  const rows = [
    { seconds: 5000, fields: { xp: field(100), total: field(10) } },
    { seconds: 1000, fields: { xp: field(80, true), total: field(5) } },
    { seconds: 1000, fields: { xp: field(90) } },
  ]
  const report = combinedGains(rows)
  assert.equal(report.count, 2)
  assert.equal(report.seconds, 6000)
  assert.equal(report.actual.ratio, 12)
  assert.equal(report.predictions.live.ratio, 12)
  assert.equal(combinedGains(rows, true).actual.ratio, 10)
  assert.equal(combinedGains(rows.slice(1), true), null)
})
