import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, blank, parseSave, validate } from './profile.js'
import { setCardTotal, founderField, bindFounder } from './intake.js'
import { cardsFrom, infernalFrom } from './pilot-read.js'
import { peakBand } from './rotation.js'
import { player } from './player.js'
import { prepare, tapMultiplier, pickTarget } from './engine.js'
import { prepare as prepare062 } from './engine-062.js'
import { Rolls } from './random.js'
import { measure } from './search.js'
import { forecast } from './field-check.js'
import { simulateRate } from './accuracy.js'
import { compareGains, runRanges } from './run-range.js'
import { locateGame } from './game-frame.js'

test('v0.6.2 cooldowns advance on elapsed time across digs and never leak between builds', () => {
  const p = demo(),
    a = player(p)
  const build = prepare062(p)
  function casts(run, seed) {
    const when = [[], [], []]
    const dig = run(seed, undefined, undefined, (k, s) => when[k].push(s))
    return { dig, when }
  }
  const first = casts(build, 40)
  const next = casts(build, 41)
  assert.equal(a.skills, 3)
  for (let k = 0; k < 3; k++) {
    const elapsed = first.dig.seconds - first.when[k].at(-1) + next.when[k][0]
    assert.ok(elapsed >= a.cd[k] && elapsed < a.cd[k] + 1)
  }
  const separate = casts(prepare062(p), 41)
  assert.ok(separate.when.every((k) => k[0] <= 1))
  assert.notDeepEqual(next.when, separate.when)
  const reset = prepare062(p, p.stats, false, { carryCooldowns: false })
  assert.deepEqual(casts(reset, 40), first)
  assert.deepEqual(casts(reset, 41), separate)
})

test('Both tap types get one full crit roll. Gold multiplies the result once', () => {
  const rolls = []
  const critical = (angry) => {
    rolls.push(angry)
    return angry ? 12 : 3
  }
  assert.equal(tapMultiplier(false, 5, critical, false), 3)
  assert.equal(tapMultiplier(false, 5, critical, true), 12)
  assert.equal(tapMultiplier(true, 5, critical, false), 15)
  assert.equal(tapMultiplier(true, 5, critical, true), 60)
  assert.equal(
    tapMultiplier(true, 5, () => 1, false),
    5,
  )
  assert.deepEqual(rolls, [false, true, false, true])
})
test('Crosshair targeting can leave the miner and always skips broken blocks', () => {
  const slots = Array.from({ length: 24 }, (_, i) => ({ hp: [2, 9, 17].includes(i) ? 5 : 0, i }))
  const aim = new Rolls(127)
  const hits = new Map()
  for (let i = 0; i < 9000; i++) {
    const { hp, i: id } = pickTarget(slots, 2, aim)
    assert.ok(hp > 0)
    hits.set(id, 1 + (hits.get(id) ?? 0))
  }
  assert.equal(hits.size, 3)
  for (const n of hits.values()) assert.ok(n > 2750 && n < 3250)
  slots[9].hp = slots[17].hp = 0
  assert.equal(pickTarget(slots, 2, aim), slots[2])
})
test('Off-target hits and Quake credit broken blocks once and retain the same timing with averaged rewards', () => {
  const p = demo(),
    roll = prepare(p),
    mean = prepare(p, p.stats, true)
  const a = player(p)
  assert.ok(a.auto > 0 && a.skills === 3)
  for (let i = 0; i < 10; i++) {
    let xp = 0,
      broken = 0,
      end = 0
    const loot = new Float64Array(7),
      counts = new Uint32Array(28)
    const d = roll(
      i,
      () => {
        broken = 0
      },
      (t, id, x, f) => {
        assert.ok(t >= end)
        end = t
        assert.ok(++broken <= 24)
        counts[id]++
        xp += x
        loot[id % 7] += f
      },
    )
    assert.equal(xp, d.xp)
    assert.deepEqual(loot, d.frags)
    assert.deepEqual(counts, d.counts)
    const m = mean(i)
    for (const key of ['floor', 'counts', 'ticks', 'seconds', 'speed'])
      assert.deepEqual(m[key], d[key])
  }
})
test('Search and Lab agree over consecutive digs when a full speed pool lasts the series', () => {
  const p = { ...demo(), speed: 10000000 }
  const search = forecast(measure(p, p.stats, { kind: 'push' }, 170000, 12)).rates
  const lab = simulateRate(p, 12)
  for (const k in lab) assert.ok(Math.abs(search[k] - lab[k]) < 1e-6)
})
test('Run bands sample rolled rewards predictably, cover fragments and ignore unsupported windows', () => {
  const p = demo(),
    snapshot = structuredClone(p)
  assert.equal(runRanges(p, { delta: 999 }), null)
  assert.equal(runRanges(p, { delta: 250001 }), null)
  const b = { before: '31000', after: '11000', delta: 20000 }
  const exact = runRanges(p, b)
  const approx = runRanges(p, { ...b, before: '31k', after: '11k' })
  assert.deepEqual(exact, runRanges(p, b))
  assert.deepEqual(p, snapshot)
  for (const k of ['xp', 'fragments', 'com', 'rare', 'epic', 'leg', 'myth', 'div']) {
    assert.ok(exact[k][0] >= 0 && exact[k][1] >= exact[k][0])
    assert.ok(approx[k][0] <= exact[k][0] && approx[k][1] >= exact[k][1])
  }
  assert.ok(exact.fragments[1] > exact.fragments[0] && exact.xp[1] > exact.xp[0])
})
test('Range verdicts use actual gains. Totals require all unlocked tiers and respect display rounding', () => {
  const keys = ['xp', 'com', 'rare', 'epic', 'leg', 'myth', 'div']
  const rows = keys.map((key) => ({ key, actual: 10, predicted: 12, approximate: false }))
  const entry = {
    rows: Object.fromEntries(keys.map((k) => [k, { before: '10', after: '20', delta: 10 }])),
  }
  const bands = { xp: [10, 10], com: [11, 15], rare: [0, 9], fragments: [59, 61] }
  const compare = (asc, items = rows) =>
    Object.fromEntries(compareGains(items, entry, asc, bands).map((r) => [r.key, r]))
  const a = compare(2)
  assert.equal(a.xp.status, 'Within')
  const rounded = { xp: [5, 15], overlap: { xp: [11, 12] } }
  assert.equal(compareGains(rows, entry, 2, rounded)[0].status, 'Unclear')
  assert.equal(a.com.status, 'Below')
  assert.equal(a.rare.status, 'Above')
  assert.equal(a.fragments.status, 'Within')
  assert.equal(a.fragments.actual, 60)
  assert.equal(a.fragments.predicted, 72)
  assert.ok(Math.abs(a.fragments.error - 20) < 1e-8)
  assert.equal(compare(0).fragments.actual, 50)
  assert.equal(compare(0).div, undefined)
  assert.equal(compare(2, rows.slice(0, -1)).fragments, undefined)
  entry.rows.com = { before: '1.00k', after: '1.01k', delta: 10 }
  assert.equal(compare(2).fragments.status, 'Unclear')
  assert.equal(compareGains(rows, entry, 2, null)[0].status, undefined)
})
test('A game window can be offset. Full portrait, empty margins and ambiguous windows stay uncut', () => {
  function frame(width, height, spans) {
    const pixels = new Uint8ClampedArray(width * 240 * 4)
    for (const [left, right] of spans)
      for (let y = 20; y < 65; y++)
        for (let x = left; x < right; x++) pixels.set([107, 82, 84, 255], 4 * (y * width + x))
    return locateGame(pixels, width, height)
  }
  assert.deepEqual(frame(1920, 1080, [[120, 600]]), { left: 120, top: 0, width: 480, height: 1080 })
  assert.equal(frame(1179, 2556, [[0, 1179]]), null)
  assert.equal(frame(1920, 1080, []), null)
  assert.equal(
    frame(1920, 1080, [
      [120, 450],
      [790, 1120],
    ]),
    null,
  )
})

test('Desktop mine and menu panes use separate card and heading origins', () => {
  const frame = new Uint8ClampedArray(1536 * 240 * 4)
  function brown(l, r, t, b) {
    for (let y = t; y < b; y++)
      for (let x = l; x < r; x++) frame.set([107, 82, 84, 255], 4 * (1536 * y + x))
  }
  brown(120, 1416, 0, 20)
  assert.equal(locateGame(frame, 1536, 864), null)
  brown(705, 1416, 24, 39)
  brown(705, 1416, 204, 221)
  assert.deepEqual(locateGame(frame, 1536, 864), {
    left: 834,
    top: 0,
    width: 453,
    height: 864,
    paneLeft: 705,
  })
  brown(120, 1416, 0, 240)
  assert.equal(locateGame(frame, 1536, 864), null)
})

test('Desktop card scan keeps fixed order, including empty slots', () => {
  const width = 709
  const grid = new Uint8ClampedArray(width * 900 * 4)
  const tab = new Uint8ClampedArray(grid.length)
  function rect(data, x, y, w, h, rgb) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) data.set([...rgb, 255], 4 * (j * width + i))
  }
  rect(tab, 0, 100, 220, 34, [107, 82, 84])
  for (let i = 0; i < 11; i++) rect(tab, 45 + 13 * i, 108, 7, 18, [250, 250, 250])
  for (let n = 0; n < 28; n++) {
    const x = Math.round(71 + 70.9 * (n % 9)),
      y = 227 + Math.round(106.3 * Math.floor(n / 9))
    if (n === 1) rect(grid, x - 28, y - 42, 57, 85, [230, 195, 80])
    if (n === 27) rect(grid, x - 28, y - 42, 57, 85, [180, 40, 40])
  }
  assert.throws(() => cardsFrom(grid), /heading/)
  grid.cardHeading = tab
  const cards = cardsFrom(grid)
  assert.equal(Object.keys(cards).length, 28)
  assert.equal(cards.dirt1, 0)
  assert.equal(cards.dirt2, 2)
  assert.equal(cards.div4, 4)
})

test('Infernals header is required and the reader respects digit count and vertical offset', () => {
  // Synthetic two-line heading with binary glyphs. No game screenshots in the test suite.
  const glyphs = {
    1: '0000700f00f00300300300300300300300300300300fc020000',
    3: '0000f00f80180180180180f801801801c01c0180180f8060000',
    0: '0000f01dc18c18c18c18c18c18c18c18c18c19c0f80f0000000',
  }
  function panel(value, y, title = true) {
    const data = new Uint8ClampedArray(709 * 880 * 4)
    function draw(x, dy, w, h) {
      for (let j = y + dy; j < y + dy + h; j++)
        for (let i = x; i < x + w; i++) data.set([236, 236, 236, 255], 4 * (709 * j + i))
    }
    if (title)
      Array.from('Infernal Card Bonuses').forEach((k, i) => {
        if (k !== ' ') draw(108 + i * 24, 0, 15, 32)
      })
    const left = Math.round(201 - (value.length - 3) * 6.4)
    Array.from('Total Infernal Cards:').forEach((k, i) => {
      if (k !== ' ') draw(Math.round(left + 12.8 * i) - 3, 52, k === ':' ? 2 : 7, 15)
    })
    Array.from(value).forEach((k, i) => {
      const x = Math.round(left + 12.8 * (22 + i)) - 5
      glyphs[k].match(/.../g).forEach((line, r) => {
        for (let j = 0; j < 10; j++)
          if (parseInt(line, 16) & (1 << (9 - j))) draw(x + j, 51 + r, 1, 1)
      })
    })
    return data
  }
  for (const [v, y] of [
    ['313', 210],
    ['13', 110],
    ['0', 340],
    ['1031', 50],
  ])
    assert.equal(infernalFrom(panel(v, y)), Number(v))
  assert.throws(() => infernalFrom(panel('313', 210, false)), /Infernal Card Bonuses/)
})

test('A corrected grade removes the provisional total. A confirmed account total survives backup and stats import', () => {
  const p = blank()
  p.asc = 1
  p.cards.dirt1 = 4
  const info = { manual: new Set() }
  setCardTotal(p, '', info)
  assert.equal(info.defer, true)
  assert.equal(p.ext.totalInf, 1)
  p.cards.dirt1 = 3
  setCardTotal(p, '', info)
  assert.equal(info.defer, false)
  assert.equal(p.ext.totalInf, 0)
  setCardTotal(p, '313', info)
  assert.equal(info.manual.has('totalInf'), true)
  const backup = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  assert.equal(backup.cards.dirt1, 3)
  assert.equal(backup.totalInfChecked, true)
  const refreshed = parseSave(JSON.stringify({ stats: { infernal_card_multi: 1.0772 } }), backup)
  assert.equal(refreshed.ext.totalInf, 313)
  assert.equal(refreshed.ext.infernalMulti, 1.0772)
  assert.equal(refreshed.cards.dirt1, 3)
  assert.equal(parseSave('{"stats":{"total_infernal_cards":321}}').ext.totalInf, 321)
  assert.throws(() => parseSave('{"stats":{"total_infernal_cards":1.7}}'), /Total Infernal/)
  p.cards.dirt1 = 4
  setCardTotal(p, '0', info)
  assert.throws(() => validate(p), /include your Archaeology/)
})

test('A projected upper endpoint can be lower than an observed stage', () => {
  const rate = {
    n: 1000,
    floors: [
      [157, 1],
      [155, 499],
      [154, 500],
    ],
    peak: 157,
  }
  assert.deepEqual(peakBand(rate, 1, 90), [154, 155])
  assert.deepEqual(peakBand(rate, 100, 90), [155, 157])
})

test('Founder status follows saved tiers and still accepts older account labels', () => {
  const p = parseSave(
    JSON.stringify({
      arch_level: 93,
      current_max_floor: 151,
      base_stats: {},
      external_upgrades: { 'Founder Lounge': 9, 'Mythic chests owned': 120 },
    }),
  )
  assert.equal(p.ext.founder, 9)
  assert.equal(p.ext.chests, 120)
  for (const v of [9, 0, 1, 13]) {
    p.ext.founder = v
    const restored = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: p }))
    const markup = founderField(restored.ext.founder, 'ext.')
    assert.match(markup, /Founder tier/)
    assert.match(markup, /name="ext.founder" min="1" max="13"/)
    assert.equal(markup.includes('checked'), v > 0)
    assert.equal(markup.includes('disabled'), v === 0)
    assert.equal(markup.includes('hidden'), v === 0)
  }
  p.ext.founder = 14
  assert.throws(() => validate(p), /Founder tier/)
})

test('Switching off Founder sends zero to the form and restores only a valid draft tier', () => {
  const changes = []
  const label = {}
  const tier = {
    value: '9',
    validity: { valid: true },
    closest: () => label,
    focus() {},
    dispatchEvent(event) {
      changes.push([event.type, event.bubbles, this.value])
    },
  }
  const toggle = { checked: false, closest: () => ({ querySelector: () => tier }) }
  bindFounder({ querySelector: () => toggle })
  toggle.onchange()
  assert.equal(label.hidden, true)
  assert.equal(tier.disabled, true)
  toggle.checked = true
  toggle.onchange()
  assert.equal(label.hidden, false)
  assert.equal(tier.disabled, false)
  assert.deepEqual(changes, [
    ['input', true, '0'],
    ['input', true, '9'],
  ])
  tier.value = '14'
  tier.validity.valid = false
  toggle.checked = false
  toggle.onchange()
  toggle.checked = true
  toggle.onchange()
  assert.equal(tier.value, '')
})
