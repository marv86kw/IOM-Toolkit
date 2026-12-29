import test from 'node:test'
import assert from 'node:assert/strict'
import { firstPassage, stageRecorder, stageSummary } from './stage-odds.js'
import { prepare } from './engine.js'
import { blank, demo } from './profile.js'
import { optimize, measure } from './search.js'
import { stageReport } from './projections.js'

test('Exact finish, cumulative upper decile, maximum and ties are distinct', () => {
  assert.deepEqual(
    stageSummary([
      [172, 1],
      [171, 9],
      [170, 30],
      [169, 60],
    ]),
    { n: 100, modes: [169], modeCount: 60, top: 171, topHits: 10, peak: 172, peakHits: 1 },
  )
  const tied = stageSummary([
    [3, 4],
    [2, 48],
    [1, 48],
  ])
  assert.deepEqual(tied.modes, [1, 2])
  assert.equal(tied.top, 2)
  assert.equal(tied.topHits, 52)
})

test('10% per dig takes 7, 16 and 22 attempts, charging only to entry on the last', () => {
  assert.deepEqual(firstPassage(Array(10).fill(70), Array(90).fill(100)), {
    ticks: [670, 1570, 2170],
    resolution: 1,
  })
  assert.deepEqual(firstPassage([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], []).ticks, [5, 8, 9])
  assert.deepEqual(firstPassage([0], []).ticks, [0, 0, 0])
  assert.equal(firstPassage([], [10]), null)
  assert.throws(() => firstPassage([2], [0]), /duration/)
  assert.throws(() => firstPassage([NaN], []), /duration/)
})

test('Unequal costs agree with explicit enumeration of independent restarts', () => {
  const distribution = new Map()
  const enumerate = (t, p) => {
    if (t > 32) return
    for (const arrival of [2, 4]) {
      const end = t + arrival
      distribution.set(end, (distribution.get(end) ?? 0) + p / 4)
    }
    for (const miss of [3, 5]) enumerate(t + miss, p / 4)
  }
  enumerate(0, 1)
  const sorted = [...distribution].sort((a, b) => a[0] - b[0])
  const expected = [0.5, 0.8, 0.9].map((q) => {
    let sum = 0
    return sorted.find(([, p]) => (sum += p) >= q)[0]
  })
  assert.deepEqual(firstPassage([2, 4], [3, 5]).ticks, expected)
})

test('Long waits round up within one grid step per attempt', () => {
  const { ticks, resolution } = firstPassage([1], Array(3999).fill(101))
  assert.ok(resolution > 1)
  for (const [i, q] of [0.5, 0.8, 0.9].entries()) {
    const count = Math.ceil(Math.log1p(-q) / Math.log(3999 / 4000))
    const exact = (count - 1) * 101 + 1
    assert.ok(ticks[i] >= exact && ticks[i] <= exact + count * (resolution - 1))
  }
})

test('Rare peaks stay visible without false precision and record targets are deduplicated', () => {
  const trace = stageRecorder(100),
    ends = []
  for (let i = 0; i < 100; i++) {
    const end = i < 60 ? 169 : i < 90 ? 170 : i < 99 ? 171 : 172
    ends.push(end)
    for (let stage = 1; stage <= end; stage++) trace.enter(stage, (stage - 1) * 2)
    trace.finish(400)
  }
  const info = trace.forecast(ends, 170)
  assert.deepEqual(
    info.rows.map((r) => [r.stage, r.hits]),
    [
      [169, 100],
      [170, 40],
      [171, 10],
      [172, 1],
    ],
  )
  assert.deepEqual(info.rows[2].ticks, [2740, 6340, 8740])
  assert.equal(info.rows[3].ticks, null)
  const html = stageReport(170, { stageOdds: info, wins: 10 })
  assert.match(html, /Only 1 hit/)
  assert.match(html, /1 of 100/)
  assert.match(html, /10%<\/b> to beat it/)
  assert.doesNotMatch(html, /floor|NaN|undefined/i)
})

test('Recording entries leaves seeded gameplay and build scores unchanged', () => {
  const p = demo(),
    simulate = prepare(p),
    entries = []
  const observed = simulate(42, (s, t) => entries.push([s, t]))
  assert.deepEqual(observed, prepare(p)(42))
  assert.deepEqual(entries[0], [1, 0])
  assert.equal(entries.length, observed.floor)
  assert.ok(
    entries.every(
      ([s, t], i) => s === i + 1 && t <= observed.ticks && (!i || entries[i - 1][1] <= t),
    ),
  )
  const args = [p, p.stats, { kind: 'push' }, 535, 100, true]
  const { stageOdds, ...scored } = measure(...args, null, true)
  assert.deepEqual(scored, measure(...args))
  assert.equal(stageOdds.rows.find((r) => r.stage === p.record + 1).hits, scored.wins)
})

test('Both verified push builds include compact odds and handle an unobserved next record', () => {
  const result = optimize({
    profile: { ...blank(), record: 170 },
    goal: { kind: 'push' },
    mode: 'quick',
    iterations: 100,
  })
  for (const build of [result.current, result.pick]) {
    const { rows, ...summary } = build.stageOdds
    assert.deepEqual(summary, stageSummary(build.summary.floors))
    assert.deepEqual(rows.at(-1), { stage: 171, hits: 0, ticks: null })
    assert.match(stageReport(170, build), /Not reached/)
    assert.ok(!('entries' in build) && !('floors' in build))
  }
  assert.ok(result.shortlist.every((build) => !build.stageOdds))
})
