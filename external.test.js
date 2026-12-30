import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { externalPins, prepareLobo, prepareSimen } from './external.js'
import { blockIDs } from './tables.js'

const json = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const cases = json('./oracle.json')
const reference = json('./external-oracle.json')
const close = (a, b, tolerance = 1e-7) =>
  assert.ok(Math.abs(a - b) <= tolerance, String(a) + ' vs ' + String(b))

for (const [id, prepare] of Object.entries({ lobo: prepareLobo, simen: prepareSimen })) {
  test(id + ' matches upstream Python on all synthetic profiles and pinned seeds', () => {
    const { pin, runs } = reference[id]
    assert.equal(externalPins[id].split('/').at(-1), pin)
    assert.equal(runs.length, cases.length)
    for (const [i, { profile }] of cases.entries()) {
      const before = structuredClone(profile)
      const run = prepare(profile)
      const averaged = prepare(profile, profile.stats, true)
      assert.equal(runs[i].length, 3)
      for (const [j, [floor, seconds, xp, frags, counts, speed]] of runs[i].entries()) {
        const seed = [0, 1, 19][j]
        let last = 0
        let gained = 0
        const loot = Array(7).fill(0)
        const actual = run(seed, undefined, (t, k, amount, fragments) => {
          assert.ok(t >= last && t <= seconds)
          gained += amount
          loot[k % 7] += fragments
          last = t
        })
        assert.equal(actual.floor, floor)
        assert.equal(actual.seconds, seconds)
        assert.equal(actual.speed, speed)
        close(actual.xp, xp, 1e-6)
        close(gained, xp, 1e-6)
        frags.forEach((v, k) => {
          close(v, actual.frags[k])
          close(v, loot[k])
        })
        blockIDs.forEach((key, k) => assert.equal(actual.counts[k], counts[key] || 0))
        const expected = averaged(seed)
        assert.deepEqual({ ...expected, xp: actual.xp, frags: actual.frags }, actual)
      }
      assert.deepEqual(profile, before)
    }
  })

  test(id + ' takes each starting pool from the caller and ignores Diggy', () => {
    const profile = structuredClone(cases.at(-1).profile)
    const run = prepare(profile)
    const first = run(42)
    profile.speed = first.speed + 100000
    const second = run(43)
    Object.assign(profile.ext, { diggyUnlocked: 1, diggyLevel: 20, diggyPotency: 9 })
    assert.deepEqual(second, prepare(profile)(43))
    assert.ok(second.speed > first.speed)
  })
}

test('Only the SimenB variant credits OB and Founder, at thresholds 38, 66, and 5', () => {
  const profile = structuredClone(cases.at(-1).profile)
  const get = (prepare, obelisk, founder) => {
    const ext = { ...profile.ext, obelisk, founder, ob38Claim: 2, ob66Claim: 2 }
    const run = prepare({ ...profile, ext }, profile.stats, true)(13)
    return { ...run, loot: run.frags.reduce((sum, v) => sum + v) }
  }
  const base = get(prepareLobo, 37, 4)
  assert.deepEqual(get(prepareLobo, 66, 5), base)
  assert.deepEqual(get(prepareSimen, 37, 4), base)
  const ob38 = get(prepareSimen, 38, 4)
  const ob65 = get(prepareSimen, 65, 4)
  const ob66 = get(prepareSimen, 66, 4)
  const founder5 = get(prepareSimen, 66, 5)
  assert.deepEqual(ob65, ob38)
  assert.ok(base.loot < ob38.loot && ob65.loot < ob66.loot && ob66.loot < founder5.loot)
  assert.deepEqual(base.counts, founder5.counts)
  assert.equal(base.xp, founder5.xp)
  assert.equal(base.seconds, founder5.seconds)
})
