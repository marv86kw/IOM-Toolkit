import test from 'node:test'
import assert from 'node:assert/strict'
import { forecast, measured, differences } from './field-check.js'
import { buildFor, evaluate } from './accuracy.js'
import { demo } from './profile.js'
import { player } from './player.js'
import { measure } from './search.js'
import { measures } from './pilot-data.js'
import { contribution } from './submission.js'
const p = { ...demo(), source: 'v2.2.66', private: 'remove-this', fragments: [5, 3, 1, 0, 0, 0] }
const context = { level: String(p.level), maxStamina: String(player(p).stamina) }
const pair = {
  before: { ...context, bank: '30k', com: '123', div: '0', xp: '14k', speedPool: '5000' },
  after: { ...context, bank: '10k', com: '523', div: '0', xp: '54k' },
}
const read = (before = {}, after = {}) =>
  measured(
    p,
    {
      before: { ...pair.before, ...before },
      after: { ...pair.after, ...after },
    },
    {},
  )

test('XP and six fragment rates use optimizer time even when ranked by ticks', () => {
  const row = measure(p, p.stats, { kind: 'xp', basis: 'ticks' }, 17, 20)
  const pred = forecast(row)
  assert.deepEqual(Object.keys(pred.rates), measures)
  assert.equal(pred.n, 20)
  assert.ok(Math.abs(pred.rates.xp - (row.xp * 1000) / 60) < 1e-7)
  row.loot
    .slice(1)
    .forEach((v, i) =>
      assert.ok(Math.abs(pred.rates[measures[i]] - (v * 1000) / (row.minutes * 60)) < 1e-7),
    )
  const diff = differences(read().entry, { xp: 1500, com: 25, div: 0.1 })
  assert.deepEqual(
    diff.map((r) => [r.key, r.predicted, r.actual, r.error]),
    [
      ['xp', 30000, 40000, -25],
      ['com', 500, 400, 25],
      ['div', 2, 0, null],
    ],
  )
  assert.ok(diff.every((r) => r.approximate))
  assert.throws(() => forecast({ ...row, minutes: 0 }))
})

test('quick comparisons produce replayable, sanitized contributions and preserve OCR corrections', () => {
  const { payload } = measured(p, pair, { before: { com: '121', url: 'remove-this' }, after: {} })
  assert.deepEqual(contribution(payload.profile, payload.windows), payload)
  assert.equal(payload.profile.version, p.source)
  assert.equal(payload.windows[0].reader.before.com, '121')
  assert.equal(payload.windows[0].rows.com.before, '123')
  assert.doesNotMatch(JSON.stringify(payload), /fragments|remove-this|consent|discord/)
  const entry = { submission: payload, status: 'accepted', date: '2026-12-29', seq: 1 }
  assert.equal(buildFor(entry).speed, 5000)
  assert.equal(evaluate([entry], 'com', false).summary.observed, 20)
  assert.equal(evaluate([entry], 'xp', false).summary.observed, 2000)
  assert.equal(evaluate([entry], 'com', true).summary, null)
  assert.equal(evaluate([{ ...entry, status: 'pending' }], 'com', false).summary, null)
})

test('two captures must describe the same verified profile and a real spend', () => {
  for (const bad of [demo(), { ...p, pending: [3] }, { ...p, exampleBuild: true }])
    assert.throws(() => measured(bad, pair, {}))
  assert.throws(() => read({ level: '72' }), /level/)
  assert.throws(() => read({}, { maxStamina: '27' }), /stamina/)
  assert.throws(() => read({ xpCap: '10m' }, { xpCap: '12m' }), /XP/)
  assert.throws(() => read({ bank: '5k' }), /decrease/)
  assert.throws(() => read({ bank: '11k' }), /precision/)
  assert.throws(() => read({}, { com: '89' }), /fell/)
  assert.equal(read({ bank: '1300' }, { bank: '301' }).payload, null)
  assert.ok(read({ bank: '1300' }, { bank: '300' }).payload)
})

test('partial or lower-resolution readings never invent gains', () => {
  const { entry, warnings } = read({ level: '', rare: '13', epic: '230k' }, { epic: '231k' })
  assert.ok(warnings.some((s) => s.includes('Rare')))
  assert.equal(entry.rows.rare, undefined)
  assert.equal(entry.rows.xp, undefined)
  assert.equal(entry.rows.epic.delta, null)
  assert.deepEqual(
    differences(entry, { com: 20, div: 0 }).map((r) => r.key),
    ['com', 'div'],
  )
  assert.equal(entry.rows.div.delta, 0)
})

function saved(seq, amount, bank, rate, release = 'v1.2.3') {
  const { payload } = read(
    { bank: String(bank + 3000), com: '0' },
    { bank: '3000', com: String(amount) },
  )
  const rates = Object.fromEntries(measures.map((k) => [k, k === 'com' ? rate : 1]))
  payload.windows[0].forecast = { source: 'search', n: 300, version: release, rates }
  return { submission: payload, date: '2026-01-0' + seq, seq, status: 'accepted' }
}
test('snapshot validation drops unrelated data and preserves the forecast through private review', () => {
  const { profile, windows } = saved(1, 5, 9000, 1).submission
  const clean = contribution(profile, windows)
  const f = windows[0].forecast
  f.rates.name = 'ignore'
  f.screenshot = 'ignore'
  assert.deepEqual(contribution(profile, windows), clean)
  for (const bad of [
    { source: 'unknown' },
    { version: 'wrong' },
    { n: 0 },
    { n: 1.2 },
    { rates: {} },
    { rates: { ...f.rates, com: Infinity } },
    { rates: { ...f.rates, xp: -1 } },
  ])
    assert.throws(() => contribution(profile, [{ ...windows[0], forecast: { ...f, ...bad } }]))
})
test('historical forecasts stay separate by method and release, WAPE is rate-weighted and bias is signed', () => {
  const a = saved(1, 100, 10000, 11)
  const b = saved(2, 40, 2000, 18)
  const c = saved(3, 10, 1000, 3, 'v1.2.4')
  const d = saved(4, 10, 1000, 8)
  d.submission.windows[0].forecast.source = 'replay'
  const e = saved(5, 10, 1000, 5)
  delete e.submission.windows[0].forecast
  const records = [e, d, c, b, a, { ...a, status: 'pending' }, { ...b, status: 'excluded' }]
  const report = evaluate(records, 'com', false, '', undefined, 'search v1.2.3')
  assert.deepEqual(
    report.windows.map((w) => w.seq),
    [2, 1],
  )
  assert.equal(report.summary.wape, 10)
  assert.ok(Math.abs(report.summary.bias + 10 / 3) < 1e-8)
  assert.equal(report.rewards.find((r) => r.key === 'div').wape, null)
  assert.equal(report.rewards.find((r) => r.key === 'epic').n, 0)
  assert.deepEqual(
    report.windows[0].gains.map((g) => g.key),
    ['xp', 'com', 'div'],
  )
  assert.equal(report.windows[0].gains[1].error, -10)
  const exact = evaluate(records, 'xp', true, '', undefined, 'search v1.2.3')
  assert.equal(exact.summary, null)
  assert.deepEqual(
    exact.windows[0].gains.map((g) => g.key),
    ['com', 'div'],
  )
  assert.equal(evaluate(records, 'com', false, 'v2.2.65').windows.length, 0)
  assert.equal(evaluate(records, 'com', false, '', undefined, 'replay v1.2.3').summary.n, 1)
  const replay = evaluate(records, 'com', false)
  assert.equal(replay.summary.n, 5)
  assert.equal(replay.windows[0].n, 128)
  const single = evaluate([e], 'com', false).summary.predicted
  // Every replay must match exactly. Adding five equal rates can round the mean by one ULP.
  assert.equal(replay.rows.length, 5)
  for (const row of replay.rows) assert.equal(row.sim, single)
  assert.ok(Math.abs(replay.summary.predicted - single) <= Number.EPSILON * single)
})

const start41 = { ...p, level: 41, stats: [10, 10, 10, 10, 1, 0, 0] }
const burn41 = {
  before: { level: '41', bank: '13634', xp: '16881', com: '410', rare: '3.55', epic: '57.95', leg: '3.26' },
  after: { level: '42', bank: '3312', xp: '1061', com: '511', rare: '83.42', epic: '99.72', leg: '3.50' },
  levelUp: 'unchanged',
}
test('41 to 42 credits the completed XP bar and server recomputes gains', () => {
  const { entry, payload } = measured(start41, burn41, {})
  assert.deepEqual(['bank','com','rare','epic','leg','xp'].map(k => entry.rows[k].delta),
    [10322,101,79.87,41.77,0.24,5344.710579])
  assert.equal(entry.levelUnchanged, null)
  assert.equal(entry.rows.xp.rateApproximate, true)
  const record = { submission: payload, status: 'accepted', date: '2027-01-01', seq: 1 }
  assert.equal(buildFor(record).level, 41)
  assert.ok(evaluate([record], 'xp', false).summary)
  assert.equal(evaluate([record], 'xp', true).summary, null)
  assert.deepEqual(contribution(payload.profile, payload.windows), payload)
  payload.windows[0].rows.xp.delta = 99
  assert.equal(contribution(payload.profile, payload.windows).windows[0].rows.xp.delta, entry.rows.xp.delta)
  for (const levelUp of [null, 'invalid', undefined])
    assert.throws(() => contribution(payload.profile, [{ ...entry, levelUp }]))
  assert.throws(() => contribution(payload.profile, [{ ...entry, levelUnchanged: true }]))
})
test('multiple levels, missing XP, mismatched XP targets and reversed levels', () => {
  const read = after => measured(start41, { ...burn41, after: { ...burn41.after, ...after } }, {})
  assert.equal(read({level:'43'}).entry.rows.xp.delta, 30742.363273)
  for (const after of [{xp:''}, {xpCap:'100'}, {xp:'100k'}]) {
    const out = read(after)
    assert.equal(out.payload.windows[0].rows.xp, undefined)
    assert.equal(out.entry.rows.com.delta, 101)
  }
  assert.throws(() => read({level:'40'}))
  assert.throws(() => read({level:'41'}))
})
test('changes to a build during a burn keep gains separate from replays', () => {
  const { payload, replay } = measured(start41, { ...burn41, levelUp: 'changed',
    after: { ...burn41.after, maxStamina: '566' } }, {})
  assert.equal(replay, null)
  assert.equal(payload.windows[0].levelUp, 'changed')
  assert.throws(() => buildFor({submission: payload}), /changed/)
  assert.deepEqual(contribution(payload.profile, payload.windows), payload)
})
