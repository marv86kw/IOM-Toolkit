import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, duplicate, pool, imported, sample, packet, number } from './pilot-data.js'
import { cardsFrom, captureFrom, slots, progress } from './pilot-read.js'
import { blank } from './profile.js'

const window1 = {
  before: { bank: '10,000', rare: '100', com: '0', xp: 20 },
  after: { bank: '8000', rare: '106', com: '0', xp: 1 },
}
const meta = { mode: 'rabbit', taps: 'none', seconds: null }
test('net bank denominator, zero, missing, XP rollover', () => {
  const { rows, ready } = compare(window1)
  assert.equal(rows.rare.per1000, 3)
  assert.equal(rows.com.delta, 0)
  assert.equal(rows.myth, undefined)
  assert.equal(rows.xp, undefined)
  assert.equal(ready, true)
  assert.equal(compare({ ...window1, sameLevel: true }).ready, false)
})
test('net decrease required, no purchases or incomplete readings', () => {
  for (const [b, r] of [
    [900, 20],
    [1000, 20],
    [1100, 20],
    [400, 0],
    [400, ''],
    [400, -1],
    [400, '5kfoo'],
  ]) {
    assert.equal(
      compare({ before: { bank: 900, com: 1 }, after: { bank: b, com: r } }).ready,
      false,
    )
  }
  assert.equal(compare({ before: { bank: 1200 }, after: { bank: 500 } }).ready, false)
})
test('abbreviated values are not pooled or interpreted as zero', () => {
  const p = {
    before: { bank: '12k', com: '295k', div: '1' },
    after: { bank: '1k', com: '295k', div: '25' },
  }
  const x = compare(p)
  assert.equal(x.rows.com.delta, null)
  assert.equal(x.rows.div.rateApproximate, true)
  assert.deepEqual(pool([x]), {})
  assert.equal(number('1.00k').step, 10)
  assert.equal(number('1.0k').step, 100)
  assert.throws(() => number('1.3', true))
  assert.throws(() => number('1,20'))
})
test('aggregate rates use summed denominators per resource', () => {
  const y = compare({ before: { bank: 4000, rare: 0 }, after: { bank: 1000, rare: 4 } })
  const rates = pool([compare(window1), y])
  assert.equal(rates.rare.per1000, 2)
  assert.equal(rates.com.netBankSeconds, 2000)
  assert.equal(rates.com.samples, 1)
})
test('import explicitly excludes personal, unrelated and arbitrary fields', () => {
  const raw = {
    version: 'v2.2.66',
    player: 'private',
    stats: { obelisk_level: 31, id: 'private', current_floor: 31 },
  }
  assert.deepEqual(imported(JSON.stringify(raw)), {
    kind: 'game',
    version: 'v2.2.66',
    bonuses: { obelisk: 31 },
  })
  const p = blank()
  p.name = 'private'
  p.ext.user = 'private'
  const x = imported(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  assert.deepEqual(x.stats, [0, 0, 0, 0, 0, 0, 0])
  assert.equal(JSON.stringify(x).includes('private'), false)
  assert.throws(() =>
    imported(JSON.stringify({ format: 'iom-tools/1', profile: { ...p, up: { name: 'private' } } })),
  )
})
test('reader corrections and opt-in fields, no hidden screenshot data', () => {
  const scans = { before: { rare: '98', url: 'private', xp: '511' }, after: { rare: '106' } }
  const entry = sample(window1, scans, meta)
  assert.equal(entry.rows.rare.before, '100')
  assert.deepEqual(entry.reader.before, { rare: '98' })
  assert.equal(JSON.stringify(packet({}, [entry])).includes('private'), false)
})
test('screen grid is family-major with all empty positions retained', () => {
  assert.equal(slots.length, 28)
  assert.deepEqual(slots.slice(0, 5), ['dirt1', 'dirt2', 'dirt3', 'dirt4', 'com1'])
  assert.equal(slots.at(-1), 'div4')
  const blankScreen = new Uint8ClampedArray(709 * 1536 * 4)
  assert.throws(() => cardsFrom(blankScreen))
  assert.deepEqual(captureFrom(blankScreen).values, {})
})
test('synthetic fixed slot frames do not shift around empty slots', () => {
  const data = new Uint8ClampedArray(709 * 1300 * 4)
  const rect = (x, y, w, h, c) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set(c, 4 * (j * 709 + i))
  }
  rect(0, 670, 226, 34, [107, 82, 84])
  for (let i = 0; i < 11; i++) rect(45 + i * 13, 679, 7, 16, [255, 255, 255])
  const colors = [
    [10, 10, 10],
    [130, 130, 130],
    [220, 160, 80],
    [20, 230, 200],
    [155, 32, 41],
  ]
  slots.forEach((k, i) =>
    rect(
      Math.round(71 + 70.9 * (i % 9)) - 28,
      797 + Math.round(106.3 * Math.floor(i / 9)) - 42,
      57,
      85,
      colors[i % 5],
    ),
  )
  const a = cardsFrom(data)
  slots.forEach((k, i) => assert.equal(a[k], i % 5))
})
test('mixed conditions never pooled and reformatted duplicates identified', () => {
  const a = sample(window1, {}, meta)
  const b = sample(window1, {}, { ...meta, taps: 'some' })
  const c = sample({ ...window1, before: { ...window1.before, bank: '10000' } }, {}, meta)
  const reports = packet({}, [a, b]).pooledByCondition
  assert.equal(reports.length, 2)
  assert.equal(reports[0].unabbreviated.rare.samples, 1)
  assert.ok(duplicate([a], c))
  assert.equal(a.levelUnchanged, null)
})
test('exports allow player-only data without a dig claim', () => {
  const data = packet({ level: 7 }, [])
  assert.equal(data.profile.level, 7)
  assert.deepEqual(data.windows, [])
  assert.deepEqual(data.pooledByCondition, [])
})
test('abbreviated bank labels do not make the measured fragment counts inexact', () => {
  const p = {
    before: { bank: '35k', com: '101', xp: '7.2m', level: '4' },
    after: { bank: '15k', com: '501', xp: '9.2m', level: '4' },
    sameLevel: true,
  }
  const x = sample(p, {}, meta)
  assert.equal(x.rows.bank.delta, 20000)
  assert.equal(x.rows.com.abbreviated, false)
  assert.equal(x.rows.com.rateApproximate, true)
  assert.equal(x.rows.xp.delta, 2e6)
  assert.equal(pool([x], true).com.per1000, 20)
  assert.equal(x.digsite.after.level, '4')
  p.after.level = '5'
  assert.equal(compare(p).ready, false)
  p.sameLevel = false
  assert.equal(compare(p).ready, true)
  assert.equal(compare(p).rows.xp, undefined)
})

test('stamina counters distinguish a thin closed 8 from a 0 on either baseline', () => {
  for (const line of [14, 15]) {
    const lum = new Uint8Array(709 * 26)
    const ink = (x, y) => { lum[(4 + y) * 709 + x] = 230 }
    for (let y = -2; y < 18; y++) ink(115, y)
    for (let y = 0; y <= line; y++) {
      for (let x = 0; x < 8; x++) {
        if (x === 0 || x === 7 || y === 0 || y === line || y === 8) ink(100 + x, y)
        if (x === 0 || x === 7 || y === 0 || y >= 14) ink(130 + x, y)
      }
    }
    for (let x = 0; x < 8; x++) ink(130 + x, 15)
    assert.deepEqual(progress(lum, 4, 98, 140), ['8', '0'])
  }
})
