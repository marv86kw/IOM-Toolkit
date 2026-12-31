// Local image measurements only. Coordinates are normalized to screen width,
// so status bars, aspect ratio and scroll position can differ between players.
import { digit, scanPanel } from './scan.js'
import { ids } from './tables.js'

export const families = ids.slice(1)
export const slots = ids.flatMap((id) => [1, 2, 3, 4].map((n) => id + n))
export const grades = ['None', 'Standard', 'Gilded', 'Polychrome', 'Infernal']
const W = 709
export { readPixels as pixels } from './game-frame.js'
export function gray(data) {
  const out = new Uint8Array(data.length / 4)
  for (let i = 0; i < out.length; i++)
    out[i] = Math.round(0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2])
  return out
}
export const statsFrom = (data, region) => scanPanel(gray(data), !!data.cardHeading, region)

function hasCardHeading(data, y) {
  for (const x of [14, 31, 196, 216]) {
    const i = (y * W + x) * 4
    if (
      Math.abs(data[i] - 107) > 16 ||
      Math.abs(data[i + 1] - 82) > 15 ||
      Math.abs(data[i + 2] - 84) > 15
    )
      return false
  }
  return data[(y * W + 242) * 4] < 68
}

function grade(data, cx, cy) {
  let blue = 0,
    green = 0,
    gold = 0,
    red = 0,
    dim = 0,
    neutral = 0
  // Sample the frame only. No tile images or template library.
  for (let y = -42; y <= 42; y++)
    for (let x = -28; x <= 28; x++) {
      if (Math.abs(x) < 24 && Math.abs(y) < 35) continue
      const i = ((cy + y) * W + cx + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      if (b > 110 && b > 1.5 * r) blue++
      if (g > 110 && g > 1.35 * r) green++
      if (r > 160 && g > 125 && b < g * 0.85) gold++
      if (r > 87 && r > g * 2 && r > b * 1.9) red++
      if (Math.max(r, g, b) < 50) dim++
      if (Math.min(r, g, b) > 80 && Math.max(r, g, b) - Math.min(r, g, b) < 40) neutral++
    }
  if (red > 820) return 4
  if (blue > 235 && green > 170) return 3
  if (gold > 390) return 2
  if (dim > 1470) return 0
  // Standard frames have the least calibration data. Always request review.
  if (neutral > 450) return 1
  return null
}

export function cardsFrom(data, region) {
  const heading = data.cardHeading ?? data
  const height = data.length / (4 * W)
  // English "Archaeology" has 11 separated bright letters on a short tab.
  for (let y = 0; y < height - 483; y++) {
    if (!hasCardHeading(heading, y)) continue
    const top = y
    while (y < height && hasCardHeading(heading, y)) y++
    if (y - top < 24 || y - top > 40) continue
    let ink = 0,
      count = 0,
      left = 999,
      right = 0,
      prev = false
    for (let x = 30; x < 197; x++) {
      let bright = false
      for (let j = top + 3; j < y - 2; j++)
        if (heading[(j * W + x) * 4 + 1] > (data.cardHeading ? 145 : 164)) {
          ink++
          bright = true
        }
      if (bright) {
        left = Math.min(x, left)
        right = x
        if (!prev) count++
      }
      prev = bright
    }
    if (
      count < 9 ||
      count > 13 ||
      left < 39 ||
      left > 52 ||
      right < 174 ||
      right > 188 ||
      ink < 240
    )
      continue
    const start = Math.round((top + y) / 2) + 110
    if (start + 319 + 46 >= height) throw Error('Show the whole grid, including the fourth row.')
    const values = {}
    slots.forEach((key, i) => {
      region?.(key, Math.round(71 + 70.9 * (i % 9)) - 32, start + Math.round(106.3 * Math.floor(i / 9)) - 47, 64, 94)
      values[key] = grade(
        data,
        Math.round(71 + 70.9 * (i % 9)),
        start + Math.round(106.3 * Math.floor(i / 9)),
      )
    })
    if (Object.values(values).filter((v) => v !== null).length >= 15) return values
  }
  throw Error('Turn on “Show unowned and completed cards”. Include the Archaeology heading and all 28 slots in fixed order.')
}

// Thin gray edges on a compressed eight can throw off the template match.
// Require two dark interiors, bright walls on both sides and a closed waist.
function closedEight(lum, cx, top) {
  const at = (dy, dx) => lum[(top + dy) * W + cx + dx]
  const loop = (y) =>
    at(y, 0) < 100 &&
    Math.max(at(y, -3), at(y, -2)) > 146 &&
    Math.max(at(y, 1), at(y, 2), at(y, 3)) > 146
  const bar = (y) => [-1, 0, 1].every((x) => at(y, x) > 148)
  return (
    loop(3) &&
    loop(9) &&
    loop(10) &&
    [0, 1, 2].some(bar) &&
    [5, 6, 7].some(bar) &&
    [12, 13, 14].some(bar)
  )
}
function lineOfDigits(lum, x, top, limit = 6) {
  let value = ''
  for (let n = 0; n <= limit; n++) {
    const cx = Math.round(x + 9.9 * n)
    let ch = digit(lum, cx, top, true)
    if (ch === '?' && closedEight(lum, cx, top)) ch = '8'
    if (!ch) return value
    // Abbreviated suffixes can resemble digits. A k has an ascender on
    // the left and dark space at the upper right, unlike the x glyph.
    if (n && ch === 'x' && lum[(top + 1) * W + cx - 3] > 140) return value + 'k'
    if (!/[0-9.]/.test(ch)) return ''
    value += ch
  }
  return ''
}
export function readStripe(lum) {
  // Find the two rows of four dark counters against the toolbar.
  const height = lum.length / W
  let best = null,
    score = 0
  for (let y = 0; y < Math.min(height - 74, 550); y++) {
    let s = 0
    for (const x of [245, 370, 495, 620]) {
      if (lum[y * W + x] > 63) continue
      for (const dy of [0, 6, 22, 28, 42, 50, 66, 70]) if (lum[(y + dy) * W + x] < 55) s++
      for (const dy of [-5, 35, 78]) if (lum[(y + dy) * W + x] > 65) s++
    }
    if (s > score) {
      score = s
      best = y
    }
  }
  if (score < 39) return { values: {}, y: null }
  // Anchor baseline on text ink so rounded corners and shadows do not shift it.
  const values = {}
  for (let i = 0; i < 6; i++) {
    const x = [190, 315, 440, 564][i % 4]
    let top = best + (i >= 4 ? 42 : 0) + 5
    while (
      top < best + (i >= 4 ? 42 : 0) + 15 &&
      !lum.subarray(top * W + x - 4, top * W + x + 6).some((v) => v > 149)
    )
      top++
    const val = lineOfDigits(lum, x, top)
    if (/^\d{1,6}(\.\d+)?k?$/.test(val)) values[families[i]] = val
  }
  return { values, y: best }
}

// Digsite uses a larger font than the summary bar. Segment the ink to find
// centered values without assuming a fixed number of digits. A slash in
// a progress reading extends beyond the normal digit bands.
function ink(lum, top, x1, x2, threshold = 127, h = 16) {
  const groups = []
  for (let x = x1; x <= x2; x++) {
    let first = h,
      last = -1
    for (let y = 0; y < h; y++)
      if (lum[(top + y) * W + x] > threshold) {
        first = Math.min(first, y)
        last = y
      }
    if (last < 0) continue
    let g = groups.at(-1)
    if (!g || x > g.r + 1) groups.push({ l: x, r: x, first, last })
    else {
      g.r = x
      g.first = Math.min(first, g.first)
      g.last = Math.max(last, g.last)
    }
  }
  return groups
}
// The Infernals page has a centered two-line header. Only the second line
// is the account total. Section counts and multipliers appear farther down.
export function infernalFrom(data, region) {
  const lum = gray(data)
  const h = lum.length / W
  const lines = []
  for (let y = 0; y < Math.min(660, h); y++) {
    let n = 0
    for (let x = 80; x < 630; x++) if (lum[y * W + x] > 149) n++
    if (n < 9) continue
    const last = lines.at(-1)
    if (last && y - last.end <= 2) last.end = y
    else lines.push({ start: y, end: y })
  }
  for (let i = 1; i < lines.length; i++) {
    const title = lines[i - 1]
    const { start, end } = lines[i]
    if (
      title.end - title.start < 27 ||
      title.end - title.start > 36 ||
      start - title.end < 14 ||
      start - title.end > 24 ||
      end - start < 12 ||
      end - start > 18
    )
      continue
    const large = ink(lum, title.start, 80, 630, 145, title.end - title.start + 1)
    if (
      large.length !== 19 ||
      Math.abs(large[0].l - 108) > 6 ||
      Math.abs(large.at(-1).r - 602) > 6 ||
      large[8].l - large[7].r < 24 ||
      large[12].l - large[11].r < 24
    )
      continue
    const small = ink(lum, start, 80, 630, 145, end - start + 1)
    // "Total Infernal Cards:" has 19 glyphs. Check the spaces and colon
    // before decoding the centered suffix, whose position varies by length.
    if (
      small.length < 20 ||
      small.length > 25 ||
      Math.abs(small[0].l + small.at(-1).r - W) > 7 ||
      small[5].l - small[4].r < 12 ||
      small[13].l - small[12].r < 12 ||
      small[18].r - small[18].l > 4 ||
      small[19].l - small[18].r < 15
    )
      continue
    // A located label is enough to offer a crop if the digits need manual entry.
    region?.('totalInf',185,start-4,338,24)
    const digits = small.slice(19)
    let value = ''
    for (const g of digits) {
      if (g.last - g.first < 10 || g.r - g.l > 11) break
      const ch = digit(lum, Math.round((g.l + g.r) / 2), start, true)
      if (!/^[0-9]$/.test(ch)) break
      value += ch
    }
    if (value.length === digits.length && +value <= 100000) {
      return Number(value)
    }
  }
  throw Error(
    'Show the full Infernal Card Bonuses heading and Total Infernal Cards, or enter the total by hand.',
  )
}

function normalizeDigit(lum, top, cx, dy = 1.14, dx = 1.24) {
  const tmp = new Uint8Array(W * 26)
  for (let y = -3; y <= 18; y++)
    for (let x = -7; x <= 7; x++) {
      const i = (top + Math.round(y * dy)) * W + Math.round(cx + x * dx)
      tmp[(y + 5) * W + 10 + x] = lum[i]
    }
  return digit(tmp, 10, 5, true)
}

function largeDigit(lum, top, g) {
  const cx = (g.l + g.r) / 2
  // Closed loops distinguish 8, 6, 9 and 0 even after image compression.
  function stroke(x1, x2, y1, y2) {
    let n = 0
    for (let y = y1; y <= y2; y++) {
      let ink = false
      for (let x = x1; x <= x2; x++) if (lum[(top + y) * W + Math.round(cx) + x] > 124) ink = true
      if (ink) n++
    }
    return n >= Math.ceil((y2 - y1 + 1) * 0.65)
  }
  const ul = stroke(-4, -2, 3, 5),
    ur = stroke(2, 4, 3, 5),
    ll = stroke(-4, -2, 10, 12),
    lr = stroke(2, 4, 10, 12)
  const middle = stroke(0, 0, 7, 7) || stroke(0, 0, 8, 8),
    base = stroke(0, 0, 14, 15)
  // A one-pixel baseline can fall on either scan line. Require the full
  // horizontal stroke and four side walls before treating it as a closed 8.
  if (
    ul &&
    ur &&
    ll &&
    lr &&
    middle &&
    [14, 15].some((y) => [-1, 0, 1].every((x) => stroke(x, x, y, y)))
  )
    return '8'
  if (ul && ur && ll && lr && base) return middle ? '8' : '0'
  if (ul && ur && !ll && lr && base) return '9'
  if (ul && !ur && ll && lr && base) return '6'
  // A two finishes with a long baseline. A seven ends in a narrow stem.
  if (
    !ul &&
    ur &&
    !lr &&
    [14, 15].some((y) => [-3, -2, -1, 0, 1, 2].every((x) => stroke(x, x, y, y)))
  )
    return '2'
  const votes = {}
  for (const shift of [0, -0.48, 0.48]) {
    for (const scale of [1.12, 1.16]) {
      const ch = normalizeDigit(lum, top, cx + shift, scale)
      if (ch && ch !== '?') votes[ch] = (votes[ch] || 0) + 1
    }
  }
  const [winner, next] = Object.entries(votes).sort((a, b) => b[1] - a[1])
  return winner && winner[1] >= 2 && winner[1] > (next?.[1] || 0) ? winner[0] : null
}
function bigNumber(lum, top, groups) {
  let text = ''
  for (const g of groups) {
    const cx = (g.l + g.r) / 2
    if (g.first >= 10 && g.r - g.l < 5) {
      text += '.'
      continue
    }
    if (g.first >= 3 && g.r - g.l >= 7 && g.last > 12) {
      text += 'm'
      continue
    }
    let ch = largeDigit(lum, top, g)
    if (ch === 'x' && g === groups.at(-1) && g.first < 3) ch = 'k'
    text += ch || '?'
  }
  return /^\d+(\.\d+)?[km]?$/.test(text) ? text : null
}

export function progress(lum, top, x1, x2) {
  const glyphs = ink(lum, top - 3, x1, x2, 120, 22).filter(
    (g) => g.last - g.first >= 2 || (g.l > 100 && g.first >= 14),
  )
  const split = glyphs.findIndex((g) => g.last - g.first >= 18)
  if (split < 1) return []
  return [glyphs.slice(0, split), glyphs.slice(split + 1)].map((list) =>
    bigNumber(
      lum,
      top,
      list.map((g) => ({ ...g, first: g.first - 3, last: g.last - 3 })),
    ),
  )
}

function dimLevel(lum, top) {
  const small = new Uint8Array(W * 26)
  for (let y = -2; y < 18; y++)
    for (let x = 45; x < 82; x++)
      small[(y + 5) * W + x] = Math.max(0, Math.min(255, (lum[(top + y) * W + x] - 17) * 2.35))
  const parts = ink(small, 5, 48, 79, 120, 14)
  const text = parts.map((g) => digit(small, Math.round((g.l + g.r) / 2), 5, true) || '?').join('')
  return /^[1-9]\d{0,2}$/.test(text) ? text : null
}

export function captureFrom(data) {
  const base = gray(data)
  const raw = captureLuma(base)
  // Interpolation on resized windows dims the narrow strokes. Try several
  // levels on the same image. Drop contested fields without a majority.
  if (
    raw.values.bank &&
    raw.values.xp &&
    raw.context?.level &&
    families.every((k) => raw.values[k]) &&
    !data.rescaled
  )
    return raw
  const trials = [raw]
  function addTrials(luma, factors) {
    for (const factor of factors) {
      const boosted = new Uint8ClampedArray(luma.length)
      for (let i = 0; i < luma.length; i++) boosted[i] = (luma[i] - 26) * factor + 26
      trials.push(captureLuma(boosted))
    }
  }
  addTrials(base, data.narrow ? [1.27, 1.36, 1.56, 1.68] : [1.18, 1.27, 1.38])
  if (data.alternate) addTrials(gray(data.alternate), [1.36, 1.56, 1.68])
  const candidates = trials.filter((v) => v.y != null)
  if (!candidates.length) return raw
  const uncertain = []
  function consensus(which) {
    const output = {}
    const keys = new Set(candidates.flatMap((v) => Object.keys(v[which] || {})))
    for (const key of keys) {
      const votes = new Map()
      for (const t of candidates) {
        const value = t[which]?.[key]
        if (value != null) votes.set(value, 1 + (votes.get(value) || 0))
      }
      const [best, next] = [...votes].sort((a, b) => b[1] - a[1])
      if (!best) continue
      // At small window sizes the dim level digits lose strokes even
      // when the brighter counter readings agree.
      if (
        (next && best[1] <= next[1]) ||
        (data.narrow && best[1] < 2) ||
        (data.smallText && key === 'level')
      ) {
        uncertain.push(key)
        continue
      }
      output[key] = best[0]
    }
    return output
  }
  const values = consensus('values')
  const context = candidates.some((c) => c.context) ? consensus('context') : null
  return { values, context, y: candidates[0].y, uncertain }
}

function captureLuma(lum) {
  const stripe = readStripe(lum)
  const { values, y } = stripe
  if (y === null) return stripe
  const h = lum.length / W
  for (let t = y + 230; t < Math.min(y + 650, h - 55); t++) {
    if (
      ![355, 430, 484, 535, 625].every(
        (x) => lum[(t - 4) * W + x] > 82 && lum[(t + 4) * W + x] < 60 && lum[(t + 27) * W + x] < 60,
      )
    )
      continue
    let top = t + 8
    while (
      top < t + 20 &&
      lum.subarray(top * W + 366, top * W + 548).filter((n) => n > 145).length < 10
    )
      top++
    if (top >= t + 20) continue
    if (lum.subarray((top - 1) * W + 366, (top - 1) * W + 548).filter((n) => n > 105).length >= 5)
      top--
    const label = ink(lum, top, 350, 643)
    if (label.length < 15 || label.length > 23) continue
    // The second large gap is between the colon and the balance.
    const gaps = label.flatMap((a, i) => (i && a.l - label[i - 1].r >= 11 ? [i] : []))
    if (gaps.length !== 2 || gaps[1] < 12) continue
    const [xp, cap] = progress(lum, top - 86, 64, 241)
    const [sta, max] = progress(lum, top - 139, 61, 237)
    if (!cap && !max) continue
    const bank = bigNumber(lum, top, label.slice(gaps[1]))
    if (bank) values.bank = bank
    if (xp) values.xp = xp
    const speed = bigNumber(lum, top, ink(lum, top, 204, 300))
    const stage = bigNumber(lum, top - 191, ink(lum, top - 191, 165, 240))
    return {
      ...stripe,
      context: {
        level: dimLevel(lum, top - 62),
        xpCap: cap ?? null,
        stamina: sta ?? null,
        maxStamina: max ?? null,
        stage,
        speedPool: speed,
      },
    }
  }
  return stripe
}
