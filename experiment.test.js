import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo } from './profile.js'
import { measured } from './field-check.js'
import { replay, runExperiment, compare } from './experiment.js'
import { prepare as previous } from './engine-061.js'
import { prepare as combat062 } from './engine-062.js'
import { simulateRate } from './accuracy.js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { player } from './player-072.js'

test('Pin the labeled engine versions, including their shared random and block tables', () => {
  const files = {
    random: '513c54c67ebf9f35aa099a1e7319ada8329418a4b47a787ad5fc2382c1a4e246',
    tables: 'f0c195483b3aea3613c63bf6060fa4a75bb6cad38b8838b911b7b92cbfe7d1fa',
    'engine-051': '3903d06e029ba1dc83e98fa3d168222b648dcb2be2f4ff676c55b24371385f67',
    'player-051': 'f56c6ae6e18f8ea9be6b638815e36e3d0ca0130247583a5354c995f2147f2468',
    'engine-061': '5a2bd968662ba971c404febf9d0450ddbd6a7d39f0fb70c758eed45ab80f7431',
    'engine-062': '972eee9a9efbee7f3f36309f23ef2c68671d0096e5ea1c98f8878b31c4c125da',
    'engine-072': 'c50b79050288a549ae8f25bd41cabcff2fd9adc403802aac2f05bf081549bd70',
    'player-072': '5b1ebc985a57565ccaf59841b17029234bb5bf5e391f304454fceb0dfda72d5d',
    engine: 'd103fa1a9f888ab77fff2e36bf107b196d5c9809d82832d76c1d767bb39d85dd',
    player: '9b7d21dbb286b27b77c24f9a71d4e8e7ba5f63e21faf831e1ce4e2f2d45e303f',
  }
  for (const [id, hash] of Object.entries(files)) {
    let source = readFileSync(id + '.js', 'utf8').replaceAll('\r\n', '\n')
    if (['engine-061', 'engine-062', 'engine-072'].includes(id)) {
      // All three releases used this exact shared player. Check the frozen
      // dependency before comparing with the source at the original path.
      assert.ok(source.includes("from './player-072.js'"))
      source = source.replace("from './player-072.js'", "from './player.js'")
    }
    if (id === 'engine-062') {
      // Only the final read-only Dino callback is new. Removing these two
      // fragments must recover the exact v0.6.2 source pinned above.
      assert.equal(createHash('sha256').update(source).digest('hex'),
        '91f3c571d08654ce1bd0fd99b3e3f7079f476367f4ad66edc13631d8534dce22')
      source = source.replace('run(seed, onEnter, onBreak, onCast, onFinish)', 'run(seed, onEnter, onBreak, onCast)')
        .replace('    onFinish?.(slots.every(b => b.hp <= 0) ? floor : floor - 1)\n', '')
    }
    if (id === 'engine-051') {
      // Pin the instrumented file and prove that removing only its observer
      // restores the exact v0.5.1 source, with no combat or reward changes.
      assert.equal(createHash('sha256').update(source).digest('hex'),
        '4e8c0f9289e9779cc7a9efe974efb04fb668b8a2fb72367cbbd42d1fd498e009')
      source = source.replace('run(seed, onEnter, onBreak)', 'run(seed, onEnter)')
        .replace('      onBreak?.(seconds, b.id, b.xp, b.frag)\n', '')
    }
    assert.equal(
      createHash('sha256').update(source).digest('hex'),
      hash,
      'Freeze the previous release before registering a changed model: ' + id,
    )
  }
})
test('Original Lab defaults, raw and averaged controls match independent calls and preserve the build', () => {
  const p = { ...demo(), asc: 2, record: 100, speed: 12 }
  Object.assign(p.up, { 19: 20, 46: 10 })
  const before = structuredClone(p)
  const r = replay(p, 128, 170000)
  assert.deepEqual(p, before)
  const legacy = (mean,options) => simulateRate(p,128,mean,options,previous)
  assert.deepEqual(r.live, simulateRate(p,128,true,undefined,combat062))
  assert.notDeepEqual(r.live, simulateRate(p,128,true))
  assert.deepEqual(r.taps, simulateRate(p,128,true,{carryCooldowns:false},combat062))
  assert.deepEqual(r.old, legacy(false, { legacyGleamXP: true }))
  assert.deepEqual(r.now, legacy(true))
  assert.deepEqual(r.oldMean, legacy(true, { legacyGleamXP: true }))
  assert.deepEqual(r.raw, legacy(false))
  assert.equal(r.now.com, r.oldMean.com)
  const a = player(p)
  assert.ok(Math.abs(r.oldMean.xp / r.now.xp - 1 - a.gleam * (a.gleamMult - 1)) < 1e-8)
  assert.ok(r.spread.old.xp > 0)
  assert.deepEqual(replay(p, 8, 1), replay(p, 8, 1))
  assert.notEqual(replay(p, 8, 2).old.xp, replay(p, 8, 1).old.xp)
  for (const args of [
    [0, 1],
    [1, -1],
    [2, 4294967295],
    [NaN, 1],
    [1, 0.1],
  ])
    assert.throws(() => replay(p, ...args))
})
function sample() {
  const p = { ...demo(), source: 'Manual' }
  const submission = measured(
    p,
    {
      before: { bank: '20k', level: String(p.level), xp: '10', com: '0' },
      after: { bank: '5k', level: String(p.level), xp: '2000', com: '0' },
    },
    {},
  ).payload
  return { seq: 5, submission, status: 'accepted' }
}
test('Closed, repeated, rounded, missing and level-crossing windows do not silently enter scores', () => {
  const s = sample(),
    r = runExperiment([s, { ...s, seq: 6 }, { ...s, status: 'pending' }], { n: 8 })
  assert.equal(r.windows.length, 1)
  assert.equal(r.skipped['Duplicate counters'], 1)
  assert.equal(runExperiment([s], { exact: true }).windows.length, 0)
  assert.equal(runExperiment([s], { version: 'v9.99.99' }).windows.length, 0)
  assert.equal(compare(r.windows, 'fragments'), null)
  assert.equal(compare(r.windows, 'com').first.bias, null)
  assert.equal(compare(r.windows, 'com').delta, null)
  s.submission.windows[0].levelUnchanged = false
  assert.equal(compare(runExperiment([s], { n: 8 }).windows, 'xp'), null)
})
test('Weighted errors do not cancel, signed bias does, and ratio uses matched totals', () => {
  const row = (actual, x, y, bank) => {
    const pred = (p) => ({
      xp: { actual, predicted: p },
      fragments: { actual: 1, predicted: 1 },
      ratio: { actual, predicted: p },
    })
    return { bank, results: { old: pred(x), now: pred(y) } }
  }
  const rows = [row(10, 12, 9, 1000), row(30, 28, 29, 2000)]
  const c = compare(rows, 'xp')
  assert.equal(c.first.bias, 0)
  assert.equal(c.first.wape, 10)
  assert.equal(c.first.mae, 1.5)
  assert.equal(c.second.wape, 5)
  assert.equal(c.delta, 5)
  assert.equal(c.wins, 2)
  assert.equal(compare(rows, 'ratio').actual, 20)
  assert.equal(compare(rows, 'ratio').second.predicted, 19)
  assert.equal(compare([], 'xp'), null)
})
