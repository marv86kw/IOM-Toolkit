import { readPixels } from './game-frame.js'
// Local digit recognition for the English, two-column stats panel.
// One normalized intensity pattern per glyph, 10 columns by 17 rows.
const glyphs = {
  '%': '01110000001798300000365561000045337200004544620000378741000014664334420123467884788875431145545775101001378730000174565200017445520001556641000027983000000122100000000000',
  '.': '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000200000000084000000003100000000000000',
  0: '00111100000167873000056536640107530377010841026801084102680108410268000841026800084102680308410268010841026800084102680007530467000377565300004777300000000000000000000000',
  1: '00000000000137841000024795200003559520000001852000000185200000018520000001852000000185200000018520000001852000000185200000018520000112863100037999972001234332000000000000',
  2: '00122110000269973000001237610000000671000000056300000005730000000562000000166100000047500000017520000013840000004952000001593100000479332100058999861001233321000000000000',
  3: '00011000000378863000014568600000000781000000068200000006810000122781000068897000002337810100000672000000056400000005740000000573000001168200038998500001344320000000000000',
  4: '00000000000026520000003732000000383100000049200000004920000001492010000257248100045624810004641481000563148100069999992002556795100000158100000004810000000231000000000000',
  5: '00011110000259998200025954310002581000010257100001025710000002583210000259985000001226720100000574110000046410000004641000000574100012257300036898510001234320000000000000',
  6: '00012220000037898200024654520014653000011563100001156310000015877631001589997310157422672115732157311573103740156310474014742156300256546420003799720000011111000000000000',
  7: '00000000000467887410033447861000000474000000058200000006810000001670000000366000000065400000007520000000850000000194000000038300000015620000002841000000121000000000000000',
  8: '00000000000179996100157746741017640566101863036710176404670015764774001289997200177626761028630467102942025810294202581029530368101666576400027888620001334320000000000000',
  9: '00000000000046764000015888710006650256000752014800085201481008520148100764014800036866781001699998100000014810000001480000000257000011136500005999600000355540000000000000',
  x: '00000000000000000000000000000000000000000000000000045312441004652554200057376300003687410000259521000013842000003788520000464862000356266410066212463002100112000000000000',
}
const patterns = Object.entries(glyphs).map(([letter, pixels]) => [
  letter,
  Float32Array.from(pixels, (d) => Number(d) / 9),
])
// At 709 CSS pixels wide, the layout has a 9.9 px character advance.
// Omit live stamina, attack speed and speed rate. They don't identify stored levels.
const width = 709
const rows = [
  ['level', 252, 0, ''],
  ['record', 212, 1, ''],
  ['stamina', 192, 2, ''],
  ['damage', 142, 4, ''],
  ['armorPen', 252, 5, ''],
  ['crit', 192, 7, '%'],
  ['critMult', 192, 8, 'x'],
  ['superCrit', 252, 9, '%'],
  ['superMult', 252, 10, 'x'],
  ['ultra', 252, 11, '%'],
  ['ultraMult', 252, 12, 'x'],
  ['instant', 272, 13, '%'],
  ['auto', 262, 14, '%'],
  ['gold', 292, 15, '%'],
  ['goldMult', 282, 16, 'x'],
  ['xp', 491, 0, 'x'],
  ['frag', 541, 1, 'x'],
  ['xpChance', 551, 2, '%'],
  ['xpMod', 531, 3, 'x'],
  ['lootChance', 561, 4, '%'],
  ['lootMod', 541, 5, 'x'],
  ['speedChance', 571, 6, '%'],
  ['speedGain', 561, 7, ''],
  ['refundChance', 591, 9, '%'],
  ['refundGain', 581, 10, ''],
  ['gleam', 621, 11, '%'],
  ['gleamMult', 611, 12, 'x'],
]
const rowTop = (top, row) => top + Math.round(row * 24.1)
function locate(gray, compact) {
  // Look for the repeated text bands and quiet line breaks. Then confirm
  // both columns with the expected separator dots, independent of the values.
  const h = gray.length / width,
    lines = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    for (let x = 58; x < 328; x++) if (gray[y * width + x] > (compact ? 148 : 170)) lines[y]++
  }
  let best = 0,
    start = -1
  for (let y = 4; y < h - 404; y++) {
    let score = 0
    for (let r = 0; r < 17; r++) {
      const t = rowTop(y, r)
      if (
        lines[t + (compact ? 3 : 1)] > 8 &&
        lines[t + 12] > 8 &&
        lines[t - 3] < 5 &&
        lines[t + (compact ? 18 : 16)] < 5
      )
        score++
    }
    if (score < 11 || score <= best) continue
    // An early-game panel has one fewer row. An empty first line would
    // shift every field by one row while still passing the band test.
    if (compact && (y < 12 || lines[y + 7] < 9 || lines[y - 12] > 8)) continue
    // A whole row offset can match equally many bands. Test the separator
    // geometry before accepting a candidate, not after selecting one.
    let marks = 0
    for (const [key, x, r] of rows) {
      if (key === 'speedGain' || key === 'refundGain') continue
      let n = 0
      const pos = rowTop(y, r) * width + x - 20
      for (let yy = 1; yy <= 14; yy++)
        for (let dx = -3; dx <= 3; dx++)
          if (gray[pos + yy * width + dx] > (compact ? 137 : 159)) n++
      if (n > 0 && n < (compact ? 35 : 24)) marks++
    }
    if (marks >= (compact ? 9 : 15)) {
      best = score
      start = y
    }
  }
  return start < 0 ? null : start
}
export function digit(gray, cx, top, dark = false) {
  const px = new Float32Array(170),
    scores = new Map()
  let light = 0
  for (let y = 0; y < 16; y++)
    for (let x = -4; x <= 4; x++) light += gray[(top + y) * width + cx + x] > 155
  if (light === 0) return ''
  if (light < 11) {
    let mark = 0
    for (let y = 11; y < 16; y++)
      for (let x = -3; x <= 2; x++) mark += gray[(top + y) * width + cx + x] > 155
    return mark && light - mark <= 1 ? '.' : '?'
  }
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      let n = 0
      for (let y = -1; y < 16; y++)
        for (let x = -5; x < 5; x++) {
          const v = gray[(top + dy + y) * width + cx + x + dx]
          px[n++] = Math.max(0, Math.min(1, (v - 112) / 112))
        }
      for (const [k, template] of patterns) {
        if (k === '.') continue
        let error = 0
        for (let i = 0; i < 170; i++) error += (template[i] - px[i]) ** 2
        scores.set(k, Math.min(error, scores.get(k) ?? Infinity))
      }
    }
  const [a, b] = [...scores].sort((u, v) => u[1] - v[1])
  if (dark && [a[0], b[0]].includes('6') && (a[0] === '6' || a[0] === '8') && a[1] < 16) {
    // On a dark counter an 8 is closed at the upper right. A 6 is open.
    let rows = 0,
      faint = 0
    for (let y = 3; y <= 5; y++) {
      const i = (top + y) * width + cx
      const v = Math.max(gray[i + 1], gray[i + 2], gray[i + 3])
      if (v > 145) rows++
      if (v < 100) faint++
    }
    if (rows === 3) return '8'
    if (faint === 3) return '6'
  }
  // A 9 has a closed top, a waist and a right stem with no lower left
  // stroke. Check that geometry only for a close 9 vs 0 or 3 decision.
  if (a[0] === '9' && ['3', '0'].includes(b[0]) && a[1] < 13 && b[1] - a[1] < 1.1) {
    const at = (y, x) => gray[(top + y) * width + cx + x]
    const sides = (y) => Math.max(at(y, 2), at(y, 3)) > 155
    const loop = [3, 4, 5].every(
      (y) => sides(y) && Math.max(at(y, -3), at(y, -2)) > 155 && at(y, 0) < 140,
    )
    const waist = [6, 7, 8].some((y) => [-1, 0, 1].every((x) => at(y, x) > 160))
    const open = [9, 10, 11].every((y) => sides(y) && Math.max(at(y, -3), at(y, -2)) < 120)
    if (loop && waist && open) return '9'
  }
  // Recompressed panel text can leave 8 just ahead of 3. Require two
  // closed loops with a dark interior. Keep ambiguous digits unresolved.
  if (!dark && a[0] === '8' && b[0] === '3' && a[1] < 13 && b[1] - a[1] < 1.1) {
    const closed = [2, 3, 4, 8, 9, 10].every((y) => {
      const i = (top + y) * width + cx
      return (
        Math.max(gray[i - 3], gray[i - 2]) > 170 &&
        Math.max(gray[i + 1], gray[i + 2]) > 170 &&
        Math.min(gray[i - 1], gray[i]) < 135
      )
    })
    if (closed) return '8'
  }
  // Six has no upper-right stroke. Avoid resolving other near-ties.
  if (a[0] === '6' && b[0] === '8' && a[1] < 11) {
    const stroke = [3, 4].some((y) => [1, 2, 3].some((x) => gray[(top + y) * width + cx + x] > 160))
    if (!stroke) return '6'
  }
  if (a[1] > 15 || b[1] - a[1] < 1.1) return '?'
  return a[0]
}

// A reduced desktop panel blends thin strokes into the brown background.
// Match the shape of the strokes independently of the row's brightness.
const compactPatterns = patterns.map(([k, values]) => [
  k,
  values.map((_, i) => {
    let sum = 0
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++)
        if ((i % 10) + x >= 0 && (i % 10) + x < 10)
          sum += (values[i + x + 10 * y] || 0) * (x ? 1 : 2) * (y ? 1 : 2)
    return sum / 16
  }),
])
function compactDigit(gray, cx, top) {
  const scores = new Map()
  let light = 0,
    lower = 0
  for (let y = 0; y < 16; y++)
    for (let x = -4; x <= 4; x++)
      if (gray[(top + y) * width + cx + x] > 128) {
        light++
        if (y >= 10) lower++
      }
  // The dot is sometimes only a few faint pixels below the baseline.
  if (light <= 3)
    for (let y = 10; y < 17; y++)
      for (let x = -3; x <= 3; x++) if (gray[(top + y) * width + cx + x] > 110) return '.'
  if (!light) return ''
  if (light <= 19 && light - lower <= 3) return '.'
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const px = []
      let ss = 0
      for (let y = -1; y < 16; y++)
        for (let x = -5; x < 5; x++) {
          const v = Math.max(0, gray[(top + dy + y) * width + cx + x + dx] - 99)
          ss += v * v
          px.push(v)
        }
      if (ss < 1) continue
      for (const [k, template] of compactPatterns) {
        if (k === '.') continue
        let cross = 0,
          norm = 0
        for (let i = 0; i < 170; i++) {
          cross += px[i] * template[i]
          norm += template[i] ** 2
        }
        scores.set(k, Math.max(cross / Math.sqrt(ss * norm), scores.get(k) ?? 0))
      }
    }
  const [a, b] = [...scores].sort((u, v) => v[1] - u[1])
  if (!b || a[1] < 0.83) return '?'
  // A real 8 or 6 has a bar through its center. A faint right edge can
  // otherwise make a compressed 0 look like a 6. Leave near-ties for review.
  if (
    a[1] - b[1] < 0.04 &&
    [a[0], b[0]].includes('0') &&
    [a[0], b[0]].some((k) => k === '6' || k === '8')
  ) {
    const stroke = (x) => Math.max(...[5, 6, 7, 8, 9].map((y) => gray[(top + y) * width + cx + x]))
    const middle = Math.min(stroke(-1), stroke(0), stroke(1))
    if (middle < 130) return '0'
    if (middle > 150 && [a[0], b[0]].includes('8')) return '8'
  }
  // Small screenshots often lose the foot of 2 or the upper loop of 9.
  // A missing field can be reviewed without changing a build on a guess.
  if (a[1] - b[1] < 0.07 && ((a[0] === '7' && b[0] === '2') || (a[0] === '3' && b[0] === '9')))
    return '?'
  if (a[1] - b[1] < 0.012 || (a[1] < 0.89 && a[1] - b[1] < 0.025)) return '?'
  return a[0]
}

export function scanPanel(gray, compact = false, region) {
  const found = locate(gray, compact)
  const start = found === null ? null : found + Number(compact)

  if (start === null)
    throw Error(
      'No stats panel found. Use a full-width English stats screenshot or enter values below.',
    )
  const data = {}
  // Without Crosshair Auto-Tap the two Gold rows move up by one.
  const short =
    compact &&
    gray
      .subarray(rowTop(start, 16) * width, (rowTop(start, 16) + 15) * width)
      .every((v, i) => i % width < 58 || i % width > 328 || v < 148)
  for (const [key, x, row, suffix] of rows) {
    if (short && key === 'auto') continue
    const top = rowTop(start, short && (key === 'gold' || key === 'goldMult') ? row - 1 : row)
    region?.(key, x < 354 ? 15 : 353, top-4, 338, 24)
    let value = '',
      end = false
    for (let j = 0; j < 9; j++) {
      const ch = (compact ? compactDigit : digit)(gray, Math.round(x + 9.9 * j), top)
      if (ch === suffix) {
        end = true
        break
      }
      if (!ch || ch === '?' || ch === 'x' || ch === '%') break
      value += ch
    }
    if (!end || !/^\d+(\.\d{1,2})?$/.test(value)) continue
    if (!suffix && value.includes('.')) continue
    if ((key === 'level' || key === 'record') && (+value < 1 || +value > 999)) continue
    data[key] = Number(value)
  }
  if (Object.keys(data).length < 7)
    throw Error('Too few clear values. Use a sharper screenshot or enter them below.')
  return data
}

export async function readPanel(file, capture) {
  const pixels = await readPixels(file)
  const gray = new Uint8Array(pixels.length / 4)
  for (let i = 0; i < gray.length; i++)
    gray[i] = Math.round(
      0.299 * pixels[4 * i] + 0.587 * pixels[4 * i + 1] + 0.114 * pixels[4 * i + 2],
    )
  return scanPanel(gray, !!pixels.cardHeading, (...args) => capture?.(pixels,...args))
}
