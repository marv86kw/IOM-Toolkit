// Screen geometry is normalized by pixels(). No screenshots or icons are bundled.
// Read the current/max fraction independently of the label. Word lengths are
// measured in the fixed-width game font. Unknown layouts need a row selection.
import { gray, progress } from './pilot-read.js'
import { upgrades } from './tables.js'
import { available } from './infer.js'
import { upCap } from './player.js'

const labels = {
  '30:6,7,6': 27, // Unlock Ability Fairy,
  '30:8,5,5,3': 46, // Gleaming Floor Multi
  '40:5,4,6,7': 53, // Super Crit Damage
  '50:7,7,7': 54, // Maximum Stamina
  '10:3,3,11,3': 55, // All Mod Multipliers
}
function words(lum, y) {
  const spans = []
  for (let x = 122; x < 515; x++) {
    let light = 0
    for (let dy = 7; dy < 30; dy++) if (lum[(y + dy) * 709 + x] > 139) light++
    if (!light) continue
    const last = spans.at(-1)
    if (!last || x - last.end > 11) spans.push({ start: x, end: x })
    else last.end = x
  }
  return spans.map(({ start, end }) => Math.round((end - start + 4) / 12.62)).join(',')
}
export function rowChoices(p, limit) {
  return available(p).filter((k) => upCap(p, k) === limit || upgrades[k][1] === limit)
}
export function upgradeRows(data, p) {
  const lum = gray(data),
    rows = []
  const limit = lum.length / 709 - 55
  function ink(y) {
    let n = 0
    for (let x = 543; x <= 644; x++) if (lum[y * 709 + x] > 125) n++
    return n
  }
  for (let y = 4; y < limit; y++) {
    if (ink(y) < 6 || ink(y - 1) >= 6 || ink(y + 7) < 4 || ink(y + 22) > 4) continue
    const shape = words(lum, y)
    if (!shape.includes(',')) continue
    const votes = new Map()
    for (const dy of [0, 1, -1, 2, -2, 3]) {
      const [a, b] = progress(lum, y + dy, 543, 644)
      if (!/^\d{1,2}$/.test(a) || !/^[1-9]\d?$/.test(b) || +a > +b) continue
      if (!rowChoices(p, +b).length) continue
      const key = a + '/' + b
      votes.set(key, (votes.get(key) || 0) + 1)
    }
    const [first, second] = [...votes].sort((a, b) => b[1] - a[1])
    if (!first || first[1] === second?.[1]) continue
    const [level, cap] = first[0].split('/').map(Number)
    const ids = rowChoices(p, cap)
    const found = labels[cap + ':' + shape]
    // A known locked label must never become an unrelated rank of the same cap.
    const id = found ? (ids.includes(found) ? found : null) : ids.length === 1 ? ids[0] : null
    rows.push({ id, level, cap, y })
    y += 95
  }
  return rows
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
