import test from 'node:test'
import assert from 'node:assert/strict'
import { demo } from './profile.js'
import { player } from './player-072.js'
import { prepare, checkCrosshairs } from './engine-072.js'

function stream(...values) {
  return {
    next() {
      assert.ok(values.length, 'unexpected draw')
      return values.shift()
    },
  }
}

function fullSpeed() {
  const p = demo()
  p.speed = 1e7
  return p
}

test('Each eligible tile rolls once. Blue resolves next check, red holds, survivors can reroll', () => {
  const slots = Array.from({ length: 24 }, (_, i) => ({ i, hp: [20, 0, 40, 40, 150][i] || 0, mark: 0 }))
  const taps = []
  function tap(tile) {
    taps.push(tile.i)
    tile.hp -= 50
  }
  const check = (aim, rng) => checkCrosshairs(slots, 0, stream(...aim), stream(...rng), 0.66, tap)
  assert.equal(check([0.021379, 0.02138, 0, 0], [0.3, 0.9, 0.1]), 0)
  assert.deepEqual(taps, [])
  assert.deepEqual(slots.slice(0, 5).map(b => b.mark), [1, 0, 0, 2, 1])
  assert.equal(check([0.8, 0], [0]), 2)
  assert.deepEqual(taps, [0, 4])
  assert.equal(check([0.8, 0.8], []), 2)
  assert.deepEqual(taps, [0, 4, 4])
  assert.equal(slots[3].mark, 2)
  assert.equal(slots[4].hp, 50)
})

test('Reroute follows the miner path and stops on the last tile', () => {
  const slots = Array.from({ length: 24 }, () => ({ hp: 0, mark: 0 }))
  slots[11] = { hp: 10, mark: 1 }
  slots[9] = { hp: 10, mark: 0 }
  const destroy = tile => { tile.hp = 0 }
  assert.equal(checkCrosshairs(slots, 6, stream(0), stream(0), 1, destroy), 8)
  assert.equal(checkCrosshairs(slots, 8, stream(), stream(), 1, destroy), 24)
})

test('Auto-Tap kills the fourth target on swing four, leaving a strike for the fifth', () => {
  // Seed 1023 marks just the third remaining tile at the first check, on swing two.
  const p = fullSpeed()
  const times = []
  prepare(p, p.stats, false, { abilityMask: 0 })(1023, undefined, t => times.push(t))
  assert.deepEqual(times.slice(0, 6), [0.5, 1, 1.5, 2, 2, 2.5])
})

test('The 0.8 s check remainder crosses digs and stays local to each build', () => {
  const p = fullSpeed()
  const build = (opts = {}) => prepare(p, p.stats, false, { abilityMask: 0, ...opts })
  const run = build()
  const initialPhase = (run(41).ticks * 10) % 16
  const next = run(42)
  assert.notEqual(initialPhase, 0)
  assert.deepEqual(next, build({ initialPhase })(42))
  assert.notDeepEqual(next, build()(42))
  const reset = build({ carryCooldowns: false })
  reset(41)
  assert.deepEqual(reset(42), build()(42))
  assert.throws(() => build({ initialPhase: 16 }), /phase/)
})

test('Flurry advances the next hit, then restores the exit interval', () => {
  const p = fullSpeed()
  p.up[8] = 2
  const times = [], casts = []
  prepare(p, p.stats, false, { abilityMask: 2 })(1, undefined, t => times.push(t), (k,t) => casts.push([k,t]))
  assert.deepEqual(times.slice(0, 4), [0.5, 0.5, 0.75, 1])
  assert.deepEqual(casts.slice(0, 2), [[1, 0.5], [1, 77]])
})

test('Fractional cooldown, one-second recharge and full crit precision preserve panel values', () => {
  const p = fullSpeed()
  p.up[8] = 1
  p.ext.ability = 4
  p.ext.abilityPct = 18.097777920600002
  p.ext.avada = 1
  p.up[18] = 15
  p.up[29] = 10
  p.up[32] = 5
  const panel = player(p)
  const combat = player(p, p.stats, { preciseCombat: true })
  assert.equal(panel.cd[0], 16)
  assert.ok(Math.abs(combat.cd[0] - 16.38044441588) < 1e-10)
  assert.notEqual(panel.critMult, combat.critMult)
  assert.equal(panel.xp, combat.xp)
  assert.equal(panel.frag, combat.frag)
  const casts = []
  prepare(p)(41, undefined, undefined, (k, t) => casts.push(t))
  assert.deepEqual(casts.slice(0, 6), [0.5, 17, 33.5, 50, 51, 67.5])
})
