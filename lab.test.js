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
