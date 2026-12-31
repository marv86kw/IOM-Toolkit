// Screen geometry is normalized by pixels(). No screenshots or icons are bundled.
// Read the current/max fraction independently of the label. Word lengths are
// measured in the fixed-width game font. Unknown layouts need a row selection.
import { gray, progress } from './pilot-read.js'
import { upgrades } from './tables.js'
import { available, infer } from './infer.js'
import { upCap } from './player.js'

// Signatures include both lines. The cap disambiguates repeated labels,
// e.g. Stat Points vs Flat Damage and the two Flat Damage / Crit upgrades.
// Row identity comes from the label and cap. Position is used for coverage only.
const labels = {
  '11,3,4,3': [11],
  '4,6,2': [12, 15],
  '4,6,7;4,6,3': [13],
  '3,7,3;7,3,6,6': [14],
  '4,3,4,6': [16],
  '6,9,8;5,11,2': [17],
  '6,11,6,4;6,8,3': [18],
  '8,5,6,6': [19],
  '4,6,3;5,4,6,6': [20, 49],
  '11,3,4,4;8,4,3': [21],
  '6,7,4,3;6,8,3': [22],
  '3,7,3;7,3,4,2': [23],
  '8,5,5;4,6,5,6,5': [25],
  '7,5,5;3,7,3,3,3,6': [26],
  '6,7,6;4,3,4,6': [27],
  '11,3,4,4;7,7,3': [28],
  '5,11,4;7,9,3': [29],
  '4,6,4;5,4,6,3': [30],
  '5,7,3;5,8,3': [31],
  '3,4,6;3,4,5,4,2': [45],
  '8,5,5,3': [46],
  '8,5,5;6,4,4,6,3': [47],
  '4,9,6,4;9,8,6,3': [48],
  '7,11,7;7,3,6,6': [50],
  '6,5;11,3,4,4': [51],
  '10,5;6,6,3,6,6': [52],
  '5,4,6,7;3,3,4,3': [53],
  '7,7,7;9,8,3,6': [54],
  '3,3,11,3': [55],
}
function words(lum, y, top, bottom) {
  const spans = []
  for (let x = 122; x < 515; x++) {
    let light = 0
    for (let dy = top; dy < bottom; dy++) if (lum[(y + dy) * 709 + x] > 139) light++
    if (!light) continue
    const last = spans.at(-1)
    if (!last || x - last.end > 11) spans.push({ start: x, end: x })
    else last.end = x
  }
  return spans.map(({ start, end }) => Math.round((end - start + 4) / 12.62)).join(',')
}
function signature(lum, y) {
  if (!words(lum, y, 3, 21)) return words(lum, y, 19, 43)
  return words(lum, y, 7, 30) + ';' + words(lum, y, 32, 52)
}

// Green alone can mean an affordable purchase. A five-letter “Maxed”
// mark is stronger evidence, but a readable fraction always wins.
function maxButton(data, y) {
  let green = 0
  const ink = new Set()
  for (let dy = 43; dy <= 83; dy++) {
    for (let x = 542; x <= 642; x++) {
      const i = ((y + dy) * 709 + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      if (g > 75 && g > r * 1.4 && g > b * 1.2) green++
      if (dy >= 53 && dy < 74 && r > 165 && g > 165 && b > 165) ink.add(x)
    }
  }
  if (green < 2200 || ink.size < 16 || ink.size > 48) return false
  const letters = []
  for (let x = 542; x <= 642; x++) {
    if (!ink.has(x)) continue
    const last = letters.at(-1)
    if (!last || x > last.end + 2) letters.push({ start: x, end: x })
    else last.end = x
  }
  if (![3, 5].includes(letters.length)) return false
  const centered = letters.every(({ start, end }, i) => {
    const expected = 592 + 12.62 * (i - (letters.length - 1) / 2)
    return end - start >= 4 && end - start <= 10 && Math.abs((start + end) / 2 - expected) < 3
  })
  return centered ? letters.length : false
}

export function rowChoices(p, limit) {
  if (limit === null) return available(p)
  return available(p).filter((k) => upCap(p, k) === limit || upgrades[k][1] === limit)
}
export function upgradeRows(data, p) {
  const lum = gray(data),
    rows = []
  const limit = lum.length / 709 - 55
  // Normalize green rank text, and locate full-width green buttons in case
  // the numeric fraction is missing. The rank strip starts 31 px above.
  const buttons = []
  const lifted = new Uint8ClampedArray(lum.length)
  const contrast = new Uint8Array(lum.length)
  const crisp = new Uint8Array(lum.length)
  let stripe = false
  for (let y = 0; y < limit + 55; y++) {
    let green = 0
    for (let x = 543; x <= 644; x++) {
      const n = y * 709 + x
      const g = data[4 * n + 1]
      if (g > 75 && g > 1.4 * data[4 * n] && g > 1.2 * data[4 * n + 2]) {
        green++
        if (g > 135) lum[n] = Math.max(lum[n], g)
      }
      // Compression dims narrow white strokes on the dark rank strip.
      // Recover dim zeros without clipping the slanted strokes of a 4.
      // A threshold alone can make a 4 look like a 6 on the only pass
      // with a legible denominator.
      lifted[n] = (lum[n] - 26) * 1.27 + 26
      contrast[n] = lum[n] > 80 ? 255 : 0
      crisp[n] = lum[n] > 105 ? 255 : 0
    }
    if (!stripe && green > 64 && y >= 40) buttons.push(y - 31)
    stripe = green > 64
  }
  function ink(y) {
    let n = 0
    for (let x = 543; x <= 644; x++) if (lum[y * 709 + x] > 125) n++
    return n
  }
  for (let y = 4; y < limit; y++) {
    if (ink(y) < 6 || ink(y - 1) >= 6 || ink(y + 7) < 4 || ink(y + 22) > 4) continue
    const shape = signature(lum, y)
    if (!shape.includes(',')) continue
    const votes = new Map()
    const numerators = new Map()
    for (const strip of [lum, lifted, contrast, crisp]) {
      for (const dy of [0, 1, -1, 2, -2, 3]) {
        const [a, b] = progress(strip, y + dy, 543, 644)
        if (!/^(0|[1-9]\d?)$/.test(a)) continue
        numerators.set(a, (numerators.get(a) || 0) + 1)
        if (!/^[1-9]\d?$/.test(b) || +a > +b) continue
        if (!rowChoices(p, +b).length) continue
        const key = a + '/' + b
        votes.set(key, (votes.get(key) || 0) + 1)
      }
      // Reserve the contrast passes for uncertain fractions.
      if (votes.size === 1 && votes.values().next().value >= 3) break
    }
    // Clipping a denominator can bias complete pairs towards a single
    // contrast pass. With one unambiguous cap, use independent numerator
    // reads only to resolve competing ranks that each have a complete pair.
    const pairs = [...votes].sort((a, b) => b[1] - a[1])
    let [first, second] = pairs
    if (second && pairs.every(([pair]) => pair.split('/')[1] === first[0].split('/')[1])) {
      const [[best, count], runner] = [...numerators].sort((a, b) => b[1] - a[1])
      if (count >= 4 && count >= 2 * runner[1]) {
        first = pairs.find(([pair]) => pair.split('/')[0] === best)
        second = null
      } else if (best !== first[0].split('/')[0]) continue
    }
    if (!first || first[1] === second?.[1]) continue
    const [level, cap] = first[0].split('/').map(Number)
    const ids = rowChoices(p, cap)
    const id = labels[shape]?.find((k) => ids.includes(k)) ?? null
    // Accept a single complete read only when both the label and repeated
    // numerators agree. A blurred denominator cannot supply a rank alone.
    if (first[1] < 2) {
      const count = numerators.get(String(level))
      if (!id || count < 4 || [...numerators].some(([k, n]) => +k !== level && n >= count))
        continue
    }
    rows.push({ id, level, cap, y })
    y += 95
  }
  // A clipped rank can still have a complete two-line label and a visible
  // “Maxed” button. Require an unambiguous signature before suggesting a cap.
  for (const y of buttons) {
    if (rows.some((row) => Math.abs(row.y - y) < 70)) continue
    const shape = signature(lum, y)
    const mark = maxButton(data, y)
    if (!mark || !shape.includes(',')) continue
    // A toolbar over the first line can leave just the lower label visible.
    const top = (y + 25) * 709
    if (lum.subarray(top + 125, top + 513).filter((v) => v < 48).length < 130) continue
    const match = labels[shape]
    if (
      mark === 5 &&
      shape.includes(';') &&
      match?.length === 1 &&
      available(p).includes(match[0])
    ) {
      const id = match[0],
        cap = upCap(p, id)
      rows.push({ id, level: cap, cap, y })
    } else rows.push({ id: null, level: null, cap: null, maxButton: true, y })
  }
  return rows.sort((a, b) => a.y - b.y)
}

// Never infer a missing row is maxed just because a screenshot ended.
// Two different readings for the same row are an explicit conflict.
export function combineRows(p, rows) {
  const known = {}
  for (const { id, level, cap } of rows) {
    if (!id) continue
    if (
      !rowChoices(p, cap).includes(id) ||
      !Number.isInteger(level) ||
      level < 0 ||
      level > upCap(p, id)
    )
      throw Error('Check the level for ' + (upgrades[id]?.[0] || 'this upgrade') + '.')
    if (id in known && known[id] !== level)
      throw Error('Different levels for ' + upgrades[id][0] + '. Check both rows.')
    known[id] = level
  }
  return known
}

// Repeat captures of the same identified rank need only one review. Retain
// conflicts and unidentified rows so the player can inspect both crops.
export function mergeScans(rows) {
  const seen = new Set()
  return rows.filter(({ id, level, cap }) => {
    if (!id) return true
    const key = [id, level, cap].join('/')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function scanScope(p) {
  return [p.asc, p.record, p.level].join('/')
}

// A visible gap between readable cards can conceal an unreadable rank. Check
// neighboring rails too. In the 709px coordinate system the row pitch is 162px.
export function listEvidence(data, rows, p) {
  const ordered = rows.length && rows.every((r, i) => r.id && (!i || r.id > rows[i - 1].id))
  const gap = rows.some((r, i) => i && r.y - rows[i - 1].y > 195)
  if (!ordered || gap) return { gap, whole: false }
  const y = rows[0].y
  const last = rows.at(-1)
  const fits = y >= 340 && last.y + 118 <= data.length / (709 * 4) &&
    rows.every((r, i) => !i || Math.abs(r.y - rows[i - 1].y - 162) <= 8)
  // Extend the list by one row backwards. A visible panel there means the
  // first decoded fraction was not the first row. Never infer a level here.
  let rail = 0
  for (let j = y - 75; j < y - 48; j++) {
    const k = (709 * j + 54) * 4
    if (Math.max(data[k], data[k + 1], data[k + 2]) > 95) rail++
  }
  return { gap, whole: !!(fits && rail < 5 && last.id === available(p).at(-1)) }
}

// A player can confirm the entire unmaxed list or just its beginning.
// Only the three gem upgrades are known to precede every fragment upgrade.
// Neither a screenshot boundary nor missing rows alone authorize a fill.
export function hiddenLevels(p, rows, c) {
  if (!c?.hidden || !(c.complete || c.top) || !c.shots || c.skipped ||
      c.unread || c.gap || c.scope !== scanScope(p) || !Object.keys(rows).length) return {}
  const ids = available(p)
  for (const [id, level] of Object.entries(rows)) {
    if (!ids.includes(+id) || !Number.isInteger(level) || level < 0 || level >= upCap(p, id))
      return {}
  }
  const passedGems = Object.keys(rows).some(k => +k > 5)
  return Object.fromEntries(ids.filter(k =>
    !(k in rows) && (c.complete || (passedGems && k <= 5))
  ).map(k => [k, upCap(p, k)]))
}

// Remember only the values replaced by this batch. Adding another image
// must not make previously inferred caps count as observed screenshot rows.
export function clearHidden(p, info) {
  const c = info.coverage
  if (!c?.applied) return
  for (const [id, level] of Object.entries(c.applied)) {
    if (p.up[id] !== level) continue
    if (c.before[id] == null) delete p.up[id]
    else p.up[id] = c.before[id]
    if (c.pending.includes(+id) && !p.pending?.includes(+id)) (p.pending ??= []).push(+id)
  }
  info.coverage = { ...c, applied: {}, complete: false, top: false, hidden: false }
}

export function applyHidden(p, info) {
  const c = info.coverage
  const levels = hiddenLevels(p, info.rows, c)
  c.applied = levels
  c.before = Object.fromEntries(Object.keys(levels).map(k => [k, p.up[k]]))
  c.pending = (p.pending || []).filter(k => k in levels)
  Object.assign(p.up, levels)
  if (p.pending) p.pending = p.pending.filter(k => !(k in levels))
}

// Compatibility check for unresolved ranks. Reject the entire proposal when
// individually plausible caps contradict each other or the observed stats.
export function hiddenMaxProposal(result, info, observed) {
  const p = result.draft
  if (!p || !Object.keys(observed).length || info.coverage?.applied) return null
  const candidates = hiddenLevels(p, info.rows, info.coverage)
  const levels = {}
  for (const [k, v] of Object.entries(candidates)) {
    const id = +k
    if (!result.pending.includes(id)) {
      if (result.fixed[id] !== v) return null
      continue
    }
    if (Object.hasOwn(p.up, id) && p.up[id] !== v && !info.prior?.pending?.includes(id)) continue
    if (!result.domains[id].includes(v)) return null
    levels[id] = v
  }
  if (!Object.keys(levels).length) return null
  const test = infer(p, observed, { known: { ...result.fixed, ...levels }, rage: result.rage })
  return test.conflicts.length ? null : levels
}

// Apply exactly the accepted draft values. Never expand a prior selection
// when the player reaches another stage, raises a cap or edits a rank.
export function hiddenConstraints(p, info) {
  const c = info.coverage
  if (!c?.applied || c.scope !== scanScope(p)) return {}
  return Object.fromEntries(Object.entries(c.applied).filter(([id, cap]) =>
    p.up[id] === cap && cap === upCap(p, id) && !(id in info.rows)
  ))
}
