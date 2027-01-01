import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, matched, types, score, methods, eligible, inspect } from './lab-core.js'
import { demo } from './profile.js'
import { imported } from './pilot-data.js'

const example = () => {
  const p = demo()
  const base = imported(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  const rows = Object.fromEntries(
    ['bank', ...types, 'xp'].map((k) => [k, { delta: k === 'bank' ? 3500 : 42 }]),
  )
  const w = {
    mode: 'rabbit',
    manualTaps: 'none',
    levelUnchanged: true,
    rows,
    digsite: { before: {}, after: {} },
  }
  return {
    seq: 1,
    status: 'accepted',
    submission: { profile: { level: p.level, asc: p.asc, base }, windows: [w] },
  }
}
test('The same positive observations enter every MAPE and signed bias', () => {
  const f = (n) => ({ actual: 100, sim: Object.fromEntries(methods.map((m) => [m, n])) })
  const rows = [
    {
      id: 'a',
      fields: {
        com: f(130),
        rare: { ...f(70), approx: true },
        leg: { ...f(99), actual: 0 },
        epic: { ...f(1), sim: { live: 1 } },
        total: f(30),
        xp: f(1),
      },
    },
  ]
  const cells = matched(rows, types)
  assert.equal(cells.length, 2)
  const s = score(cells, 'live')
  assert.ok(Math.abs(s.mape - 30) < 1e-7 && Math.abs(s.bias) < 1e-7)
  assert.ok(s.sd > 40)
  assert.equal(matched(rows, types, true).length, 1)
  assert.equal(score([], 'old').mape, null)
})
test('No automatic acceptance or guessed allocation for conflicting stamina', () => {
  const r = example()
  assert.equal(eligible([{ ...r, status: 'pending' }]).cases.length, 0)
  const w = r.submission.windows[0]
  w.digsite.before.maxStamina = w.digsite.after.maxStamina = '501'
  delete w.rows.epic
  assert.match(inspect(r)[0].flags[0], /501 recorded/)
  assert.deepEqual(inspect(r)[0].missed, ['epic'])
  assert.equal(eligible([r]).cases.length, 0)
})
test('Controlled runs use the same build, simulate partial windows and omit incomplete totals', () => {
  const r = example(),
    w = r.submission.windows[0]
  delete w.rows.com
  w.levelUnchanged = false
  const c = eligible([r]).cases[0],
    settings = { digs: 4, trials: 4, seed: 20000000 }
  const result = compare(c, settings)
  assert.deepEqual(result, compare(c, settings))
  assert.ok(!result.fields.total && !result.fields.xp)
  for (const m of methods) {
    assert.equal(result.draws[m].total.length, 4)
    assert.ok(result.draws[m].total.every((x) => x > 0))
    assert.ok(result.fields.rare.sim[m] > 0)
  }
  assert.deepEqual(result.draws.lobo.xp, result.draws.simen.xp)
})

test('XP attribution adds back to actual Lab forecasts, including rolled rewards', () => {
  const [c] = eligible([example()]).cases
  const r = compare(c, { digs: 24, trials: 1, seed: 100001 })
  const { blocks, bonus } = r.xpBridge
  assert.equal(blocks.length, 28)
  const sum = (k) => blocks.reduce((s, b) => s + b[k], 0)
  const close = (m, n) => assert.ok(Math.abs(m - n) < 1e-5, m + ' != ' + n)
  const sim = r.fields.xp.sim
  close(sum('current'), (sim.live * 1000) / r.seconds)
  close(sum('upstream'), (sim.lobo * 1000) / r.seconds)
  close(sum('gleam'), (bonus * sim.shared * 1000) / r.seconds)
  close(sum('combat'), ((sim.shared - sim.live) * 1000) / r.seconds)
  close(sim.lobo, sim.simen)
  for (const b of blocks) {
    close(b.net, b.combat + b.gleam + b.rolls)
    if (!b.liveCount) assert.equal(b.current, 0)
    if (!b.loboCount) assert.equal(b.upstream, 0)
  }
})

test('Replays seven models on each window and preserves the v0.6.2 and v0.7.2 kernels', async () => {
  const { prepare: archived } = await import('./engine-062.js')
  const { prepare: previous } = await import('./engine-072.js')
  const { prepare: current } = await import('./engine.js')
  const { simulateRate } = await import('./accuracy.js')
  const [capture] = eligible([example()]).cases
  const trace = []
  const result = compare(capture, { digs: 8, trials: 2, seed: 1250000 }, m => trace.push(m))
  assert.deepEqual(trace, ['lobo', 'simen', 'old', 'shared', 'v062', 'v072', 'live'])
  for (const [id, kernel] of [['v062', archived], ['v072', previous], ['live', current]]) {
    const rates = simulateRate(capture.p, 8, true, undefined, kernel)
    assert.equal(result.fields.xp.sim[id], rates.xp * capture.seconds / 1000)
    assert.equal(result.draws[id].xp.length, 2)
  }
  assert.deepEqual(Object.keys(result.fields.total.sim), trace)
})

test('Benchmark uses matched aggregate scores and rejects a stale response or missing model', async () => {
  const { researchScores } = await import('./lab-core.js')
  const version = 'v0.8.0'
  const rows = methods.map((model, i) => ({ model, xp: i, total: i+1, divine: 2*i }))
  const source = { version, windows: 15, groups: 11, rows: rows.toReversed() }
  assert.deepEqual(researchScores(source, version).rows, rows)
  assert.throws(() => researchScores({ ...source, version: 'v0.7.2' }, version))
  assert.throws(() => researchScores({ ...source, rows: rows.slice(1) }, version))
  assert.throws(() => researchScores({ ...source, rows: rows.with(0, rows[1]) }, version))
  assert.throws(() => researchScores({ ...source, rows: rows.with(0, { ...rows[0], xp: null }) }, version))
  assert.throws(() => researchScores({ ...source, groups: 35 }, version))
})

test('The older private archive never credits a v0.6.2 forecast to the new simulator', async () => {
  const { archivedScores } = await import('./lab-core.js')
  const sim = { lobo: 115, simen: 118, old: 112, shared: 105, live: 103 }
  const scores = archivedScores([{fields:{xp:{actual:100,sim}}}])
  assert.deepEqual(scores.map(r => r.model), ['lobo', 'simen', 'old', 'shared', 'v062'])
  assert.ok(Math.abs(scores.at(-1).xp - 3) < 1e-6)
  assert.equal(scores.at(-1).total, null)
})

test('Release scores compare seven models on the original sets and only two on six burns', async () => {
  const { benchmarkSets } = await import('./lab-core.js')
  const { readFileSync } = await import('node:fs')
  const data = JSON.parse(readFileSync(new URL('./model-benchmark.json', import.meta.url)))
  const version = 'v0.8.0'
  const { combined, level97, sixBurns } = benchmarkSets(data, version)
  for (const [key, set] of Object.entries({ combined, level97, sixBurns })) {
    assert.deepEqual(data[key], { version, ...set })
    assert.deepEqual(set.rows.map(row => row.model), key === 'sixBurns' ? ['v072', 'live'] : methods)
  }
  assert.deepEqual(combined.rows.find(r => r.model === 'v072'), {
    model: 'v072', xp: 1.8562, total: 1.4333, divine: 4.2431,
  })
  assert.deepEqual(level97.rows.find(r => r.model === 'v072'), {
    model: 'v072', xp: 1.0046, total: 0.6952, divine: 4.0612,
  })
  assert.throws(() => benchmarkSets(data, 'v0.7.2'))
  assert.throws(() => benchmarkSets({ ...data, profile: {} }, version))
  assert.throws(() => benchmarkSets({ ...data, combined: data.level97 }, version))
  assert.throws(() => benchmarkSets({ ...data, sixBurns: { ...data.sixBurns, groups: 6 } }, version))
  assert.throws(() => benchmarkSets({
    ...data, sixBurns: { ...data.sixBurns, rows: [combined.rows[0], sixBurns.rows[1]] },
  }, version))
  data.level97.rows[1].extra = 'unexpected'
  assert.throws(() => benchmarkSets(data, version))
})

test('A toggle-specific window cannot silently use an all-Auto replay', () => {
  const r = example()
  const [capture] = eligible([r]).cases
  assert.ok(capture.p.up[8] > 0)
  assert.throws(() => compare(capture, { digs: 1, trials: 1, seed: 1, abilityMask: 0 }), /Auto/)
  r.submission.windows[0].abilityMask = 0
  assert.match(eligible([r]).skips[0].reason, /Auto/)
  r.submission.windows[0].abilityMask = 7
  assert.equal(eligible([r]).cases.length, 1)
})
