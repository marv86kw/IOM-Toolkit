import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, parseSave } from './profile.js'
import { levelXP, nextPrice, nextBuys } from './costs.js'
import { income, options, recordAfter, plan } from './planner.js'
import { measure } from './search.js'
import { budget, caps, upCap } from './player.js'
import { upgrades, requiredStage } from './tables.js'

const push = { kind: 'push' },
  xp = { kind: 'xp' }
const zero = () => Array(7).fill(0)
const fresh = () => ({ ...blank(), stats: [1, 0, 0, 0, 0, 0, 0] })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('Displayed next prices agree with the five Ascension II upgrade readings', () => {
  const p = { ...blank(), level: 95, record: 93, asc: 2, up: { 27: 19, 46: 21, 53: 27, 54: 22, 55: 5 } }
  for (const [id, amount, currency] of [
    [27, 299462, 2],
    [46, 115013, 4],
    [53, 103028, 4],
    [54, 52446, 5],
    [55, 18663, 6],
  ]) {
    const row = nextPrice(p, id)
    assert.equal(Math.ceil(row.cost), amount)
    assert.equal(row.currency, currency)
    assert.equal(row.rank, p.up[id] + 1)
  }
})
test('Every price follows the stage, level, ascension, currency and cap rules', () => {
  for (const asc of [0, 1, 2]) {
    const p = { ...blank(), level: 95, record: 93, asc }
    for (const key of Object.keys(upgrades)) {
      const id = +key
      for (let n = 0; n < upCap(p, id); n++) {
        p.up[id] = n
        const row = nextPrice(p, id)
        assert.ok(Number.isFinite(row.cost) && row.cost > 0)
        assert.equal(row.rank, n + 1)
        assert.ok(row.currency >= 0 && row.currency <= (asc ? 6 : 5))
      }
      p.up[id] = upCap(p, id)
      assert.equal(nextPrice(p, id), null)
      if (requiredStage[id] > 1)
        assert.equal(nextPrice({ ...p, up: {}, record: requiredStage[id] - 1 }, id), null)
    }
    assert.deepEqual(nextBuys(p), [])
  }
  assert.equal(nextPrice({ ...blank(), up: { 3: 5 } }, 3), null)
  assert.equal(nextPrice({ ...blank(), level: 80, up: { 3: 42 } }, 3).cost, 1000)
  for (let i = 0; i < 3; i++)
    assert.equal(nextPrice({ ...blank(), up: { 8: i } }, 8).currency, i + 1)
})
test('Planner scores equal optimizer scores on the very same runs for all four goals', () => {
  const p = fresh()
  for (const goal of [push, xp, { kind: 'frag', index: 1 }, { kind: 'block', index: 0 }]) {
    const a = income(p, 42, 12, goal)
    const b = measure(p, p.stats, goal, 42, 12)
    close(a.score, b.score)
    close(a.minutes, b.minutes)
    close(a.xp / a.minutes, b.xp)
    assert.equal(a.loot[0], 0)
  }
})
test('A forecast starts from the real record and credits a joint push only after the attempts', () => {
  const floors = [...Array(80).fill(31), ...Array(40).fill(33)]
  assert.equal(recordAfter(12, floors, 0), 12)
  assert.equal(recordAfter(12, floors, 1), 31)
  assert.equal(recordAfter(12, floors, 12), 33)
  assert.equal(recordAfter(50, floors, 50), 50)
  assert.equal(recordAfter(12, [...Array(119).fill(12), 101], 1e6), 12)
})
test('A pinned, affordable purchase uses zero time and changes no saved state', () => {
  const profile = fresh()
  const wallet = zero()
  wallet[1] = 0.58
  const args = { profile, goal: push, wallet, count: 1, pin: 9 }
  const prev = structuredClone(args)
  const a = plan(args)
  assert.deepEqual(plan(args), a)
  assert.deepEqual(prev, args)
  assert.equal(a.steps[0].item.id, 9)
  assert.equal(a.runs, 0)
  assert.equal(a.minutes, 0)
  assert.equal(a.record, 1)
  close(a.wallet[1], 0.08)
})
test('No gem income or hidden spending, even if an upgrade is explicitly selected', () => {
  const profile = fresh()
  const wallet = zero()
  wallet[0] = 299
  const r = plan({ profile, goal: push, wallet, count: 1, pin: 3 })
  assert.equal(r.buys, 0)
  assert.match(r.reason, /gems/)
  wallet[0] = 300
  const yes = plan({ profile, goal: push, wallet, count: 1, pin: 3 })
  assert.equal(yes.wallet[0], 0)
  assert.equal(yes.steps[0].item.id, 3)
})
test('Carry every resource through a level-up and conserve XP, speed, time and points', () => {
  const profile = { ...fresh(), level: 15, record: 13, speed: 5000 }
  const wallet = zero()
  const result = plan({
    profile,
    goal: xp,
    wallet,
    count: 1,
    mode: 'levels',
    xp: levelXP(15) - 0.01,
    pin: 25,
  })
  const [step] = result.steps
  assert.equal(step.wait, 1)
  assert.equal(step.level, 16)
  const rate = result.first.rate
  close(step.minutes, rate.minutes)
  close(step.xp, rate.xp - 0.01)
  for (let i = 1; i < 7; i++) close(step.wallet[i], rate.loot[i])
  assert.equal(step.speed, Math.round(profile.speed + rate.speed))
  assert.equal(step.points.length, 1)
  assert.ok(step.stats.reduce((a, b) => a + b) <= budget({ ...profile, level: 16 }))
  assert.ok(step.stats.every((v, i) => v <= caps(profile)[i]))
})
test('A low speed pool runs out once, then the leg is re-priced', () => {
  const profile = { ...fresh(), level: 15, record: 13, speed: 5 }
  const r = plan({ profile, goal: xp, count: 1, mode: 'levels', pin: 25 })
  assert.equal(r.steps[0].speed, 0)
  assert.equal(r.steps[0].wait, 1)
  assert.ok(r.steps.length >= 2)
  assert.ok(r.steps.every((s) => s.speed >= 0 && s.wallet.every((n) => n >= 0)))
  assert.equal(r.level, 16)
  close(
    r.minutes,
    r.steps.reduce((a, b) => a + b.elapsed, 0),
  )
})
test('Zero drops, currency carry and partial balances cannot produce free purchases', () => {
  const p = fresh(),
    wallet = zero()
  const rate = { loot: zero(), minutes: 4 }
  assert.equal(options(p, wallet, rate).find((x) => x.id === 9).runs, Infinity)
  rate.loot[1] = 0.1
  wallet[1] = 0.25
  const row = options(p, wallet, rate).find((x) => x.id === 9)
  assert.equal(row.runs, 3)
  assert.equal(row.minutes, 12)
})
test('Automatic purchases require a positive fresh comparison and every expense is deducted', () => {
  const wallet = Array(7).fill(99999)
  const p = fresh()
  const r = plan({ profile: p, goal: xp, wallet, count: 3 })
  assert.ok(r.buys >= 1)
  const bank = wallet.slice()
  for (const s of r.steps) {
    assert.equal(s.wait, 0)
    assert.equal(s.item.better, true)
    bank[s.item.currency] -= s.item.cost
    assert.deepEqual(s.wallet, bank)
  }
})
test('Backups may carry a fragment wallet and reject malformed or negative values', () => {
  const p = fresh()
  const read = (fragments) =>
    parseSave(JSON.stringify({ format: 'iom-tools/1', profile: { ...p, fragments } }))
  const balances = [1, 2, 3, 4, 5, 6]
  assert.deepEqual(read(balances).fragments, balances)
  for (const v of [[], [1, 2, 3, 4, 5, -1], {}, null]) assert.throws(() => read(v))
})
test('No invalid targets, unavailable upgrades, bad balances or excess XP', () => {
  const base = { profile: fresh(), goal: push }
  for (const fields of [
    { count: 11 },
    { goal: { kind: 'frag', index: 6 } },
    { goal: { kind: 'block', index: 21 } },
    { xp: levelXP(1) },
    { xp: NaN },
    { wallet: [0] },
    { pin: 55 },
    { wallet: Array(7).fill(-1) },
  ])
    assert.throws(() => plan({ ...base, ...fields }))
})

test('The planner applies the Ascension minimum with and without Founder Lounge', () => {
  for (const asc of [1, 2]) {
    for (const founder of [0, 8]) {
      const p = { ...fresh(), asc }
      p.ext.founder = founder
      const original = income(p, 42, 20)
      p.ext.obelisk = 66
      assert.deepEqual(income(p, 42, 20), original)
    }
  }
})

test('Diggy changes projected fragment income without affecting floors, XP or ticks', () => {
  const p = { ...fresh(), asc: 2, level: 65, stats: [30, 20, 0, 0, 0, 0, 0] }
  const goal = { kind: 'frag', index: 1 }
  const before = income(p, 43, 40, goal)
  Object.assign(p.ext, { diggyUnlocked: 1, diggyLevel: 10, diggyPotency: 5 })
  const after = income(p, 43, 40, goal)
  assert.ok(before.score > 0 && after.score > before.score)
  assert.deepEqual(after.floors, before.floors)
  assert.equal(after.xp, before.xp)
  assert.equal(after.ticks, before.ticks)
  assert.equal(after.score, measure(p, p.stats, goal, 43, 40).score)
})
