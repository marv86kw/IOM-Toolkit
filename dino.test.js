import test from 'node:test'
import assert from 'node:assert/strict'
import { dinoRuns } from './dino.js'
import { prepare } from './engine.js'
import { parseSave, blank, validate } from './profile.js'
import { imported } from './pilot-data.js'
import { exampleDino } from './dino-view.js'
import {
  clearsXP,
  measureDino,
  dinoSearch,
  neededXP,
  project,
  hours,
  idolSlots,
  idols,
  idolCap,
  idolDemand,
  waiting,
} from './dino.js'

test('Only full boards count, including one finished exactly on the last swing', () => {
  const p = blank()
  for (const [seed, cleared] of [
    [0, 0],
    [20, 1],
  ]) {
    const original = prepare(p)(seed)
    const measured = dinoRuns(p, p.stats, false)(seed)
    assert.equal(original.floor, 1)
    assert.deepEqual(measured, { ...original, cleared })
  }
  assert.deepEqual(
    [109, 110, 111, 150].map((n) => clearsXP(n)),
    [0, 1, 2, 41],
  )
  assert.equal(clearsXP(110, 111), 1) // A stale preview setting cannot shift the boundary.
})

test('Rank targets subtract progress once, support Buns and a next-rank reading', () => {
  const p = { rank: 8, xp: 20000 }
  assert.equal(neededXP(p, 9), 81935)
  assert.equal(neededXP(p, 10), 81935 + 183480)
  assert.equal(neededXP({ ...p, next: 100000, reduction: 10 }, 10), 80000 + 165132)
  assert.equal(neededXP({ rank: 10, xp: 270 }, 11), 330000)
  assert.equal(neededXP({ rank: 10, xp: 63853, reduction: 4 }, 11), 253206)
  for (const rank of [10, 11]) {
    assert.deepEqual(
      [19, 20, 22, 23].map((i) => idolCap(i, rank) - idols[i][2]),
      rank === 10 ? [550, 550, 330, 330] : [600, 600, 360, 360],
    )
  }
  assert.equal(neededXP({ rank: 11, xp: 0 }, 10), 0)
  assert.throws(() => neededXP({ rank: 10, xp: 330270 }, 11))
  assert.throws(() => neededXP({ ...p, reduction: 100 }, 9))
})

test('Dino unlock and ten ranks reproduce all four observed base idol caps', () => {
  assert.deepEqual(
    [19, 20, 22, 23].map((i) => idolCap(i, 10)),
    [1050, 850, 830, 830],
  )
})

test('Interleaved export slots respect Ascension and all four Dino bonuses', () => {
  assert.deepEqual(
    [0, 1, 2].map((a) => idolSlots(a).length),
    [24, 30, 37],
  )
  assert.deepEqual(idolSlots(1).slice(24), [24, 26, 28, 30, 32, 34])
  assert.equal(idols[24][0], 'Hestia')
  assert.equal(idols[34][0], 'Hades')
  assert.deepEqual(
    [19, 20, 21, 22, 23].map((i) => idolCap(i, 11, 10)),
    [1100, 900, 750, 870, 860],
  )
  for (let asc = 0; asc <= 2; asc++) {
    const owned = []
    for (const i of idolSlots(asc)) owned[i] = idolCap(i, 10)
    const rows = idolDemand({ asc, owned, balances: [0, 0, 0, 0, 0, 0] }, 11)
    assert.deepEqual(
      rows.map((x) => x.left),
      [50, 50, 0, 30, 30, ...(asc ? [0] : [])],
    )
    assert.equal(rows[0].need, 49950)
    assert.equal(rows.at(-1).missing, 0)
  }
})

test('Project parallel waits using only the limiting resource, never spend held fragments twice', () => {
  const build = { rate: 10, frags: [10, 5, 2, 3, 4, 5], secondsPerTick: 0.45 }
  const owned = idols.map((_, i) => idolCap(i, 11))
  owned[24] -= 2
  owned[34]--
  const s = { asc: 1, rank: 10, xp: 330269, owned, balances: [998, 0, 0, 0, 0, 499] }
  let a = project(s, build, 11)
  assert.deepEqual([a.quest, a.farm, a.both], [100, 100000, 100000])
  assert.equal(hours(a.both, 10000, 'ticks', build), 10)
  assert.equal(hours(a.both, 10000, 'seconds', build), 4.5)
  assert.equal(hours(a.both, 0, 'ticks', build), null)
  assert.equal(waiting(0, 0), 0)
  s.balances.fill(5000)
  a = project(s, build, 11)
  assert.equal(a.farm, 0)
  assert.equal(a.both, 100)
  assert.equal(a.limiting, 'Dino XP')
  assert.equal(project(s, { ...build, rate: 0 }, 11).both, Infinity)
  owned[34] = null
  assert.equal(project(s, build, 11).both, null)
})

test('Game and backup imports retain idol levels locally without adding inventory to the sample format', () => {
  const stats = { idols_array: Array.from({ length: 37 }, (_, i) => 10 + i) }
  const text = JSON.stringify({ stats })
  const p = parseSave(text)
  assert.equal(p.ext.hestia, p.idols[24])
  assert.equal(p.ext.hades, p.idols[34])
  const backup = JSON.stringify({ format: 'iom-tools/1', profile: p })
  assert.deepEqual(parseSave(backup).idols, stats.idols_array)
  for (const s of [text, backup]) assert.doesNotMatch(JSON.stringify(imported(s)), /idols/)
  assert.throws(() => validate({ ...p, idols: [null] }))
  assert.throws(() => validate({ ...p, idols: [-3] }))
  assert.throws(() => validate({ ...p, idols: Array(38).fill(0) }))
})

test('Dino rate uses pooled ticks and reproduces a continuous sequence without mutating the miner', () => {
  const p = exampleDino()
  p.speed = 1
  const copy = structuredClone(p)
  const sim = measureDino(p, p.stats, 25, 7, true)
  const run = dinoRuns(copy, copy.stats)
  let ticks = 0,
    xp = 0,
    seconds = 0
  for (let i = 0; i < 25; i++) {
    const r = run(7 + i)
    xp += clearsXP(r.cleared)
    ticks += r.ticks
    seconds += r.seconds
    copy.speed = r.speed
  }
  assert.ok(xp > 0)
  assert.equal(sim.rate, (1000 * xp) / ticks)
  assert.equal(sim.secondsPerTick, seconds / ticks)
  assert.equal(p.speed, 1)
  assert.equal(sim.units.length, 25)
})

test('A quick run replays the same holdout as a search. No XP means no recommendation.', () => {
  const profile = blank()
  const options = { profile, seed: 580, n: 100 }
  const r = dinoSearch(options)
  assert.equal(r.pick.rate, 0)
  assert.equal(r.comparison.better, false)
  assert.deepEqual(dinoSearch({ ...options, only: true }).current, r.current)
  assert.deepEqual(dinoSearch({ ...options, first: 111, only: true }).current, r.current)
  assert.throws(() => dinoSearch({ ...options, n: 0 }))
})

test('Counting clears leaves every published combat roll, reward, timer and tick unchanged', () => {
  for (const avg of [true, false]) {
    const p = exampleDino()
    const original = prepare(p, p.stats, avg)
    const withBoards = dinoRuns(p, p.stats, avg)
    for (let i = 0; i < 36; i++) {
      const baseline = original(i)
      const { cleared, ...rest } = withBoards(i)
      assert.deepEqual(rest, baseline)
      assert.ok(cleared === rest.floor || cleared === rest.floor - 1)
      p.speed = baseline.speed
    }
  }
})
