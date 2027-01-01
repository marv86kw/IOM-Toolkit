import { player, caps, upCap, budget } from './player.js'
import { validate } from './profile.js'
import { requiredStage, upgrades } from './tables.js'

// The three columns are the in-game label, display unit and affected upgrades.
// Keep the arithmetic in player.js, including rounding and card interactions.
export const readings = {
  stamina: ['Max stamina', '', [3, 14, 23, 26, 28, 39, 54]],
  damage: ['Damage', '', [9, 15, 18, 20, 25, 32, 34, 36, 47, 49, 51, 52]],
  armorPen: ['Armor penetration', '', [10, 17, 29, 33, 36]],
  crit: ['Crit chance', '%', [13]],
  critMult: ['Crit damage', '×', [13, 18, 30, 47]],
  superCrit: ['Super crit chance', '%', [20, 34, 37]],
  superMult: ['Super crit damage', '×', [30, 53]],
  ultra: ['Ultra crit chance', '%', [37, 49]],
  ultraMult: ['Ultra crit damage', '×', [40]],
  instant: ['Ability instacharge', '%', [39, 50]],
  auto: ['Crosshair auto-tap', '%', [34, 48, 54]],
  gold: ['Gold crosshair chance', '%', [48]],
  goldMult: ['Gold crosshair multi', '×', []],
  xp: ['XP gain', '×', [4, 11, 21, 28, 35, 45, 51]],
  frag: ['Fragment gain', '×', [5, 21, 42]],
  xpChance: ['XP mod chance', '%', [4, 24, 35, 38, 44]],
  xpMod: ['XP mod gain', '×', [38, 52, 53, 55]],
  lootChance: ['Loot mod chance', '%', [5, 24, 33, 44]],
  lootMod: ['Loot mod gain', '×', [16, 27, 52, 55]],
  speedChance: ['Speed mod chance', '%', [24, 26, 44]],
  speedGain: ['Speed mod gain', '', [52, 55]],
  refundChance: ['Stamina mod chance', '%', [3, 14, 24, 40, 44, 50]],
  refundGain: ['Stamina mod gain', '', [23, 43, 52, 55]],
  gleam: ['Gleaming floor chance', '%', [19]],
  gleamMult: ['Gleaming floor multi', '×', [46]],
}

// A1 has no Gleaming upgrades. Its Infernal cards can unlock the same readings.
export const gleamingActive = (asc, cards) =>
  asc === 2 || (asc === 1 && (cards.myth1 === 4 || cards.div2 === 4))

export const available = (p) =>
  Object.keys(upgrades)
    .map(Number)
    .filter((k) => p.record >= (requiredStage[k] || 0) && upCap(p, k) > 0)

export function displayStat(a, key, rage = false) {
  const source =
    rage && key === 'damage' ? 'rageDamage' : rage && key === 'critMult' ? 'rageCrit' : key
  return a[source] * (readings[key][1] === '%' ? 100 : 1)
}

// Imported percentages can sit a few millionths of a percentage point
// either side of a half-cent boundary. Keep this tolerance in the reader,
// separate from combat and from the exact integer fields.
export const displayTolerance = (unit) => unit === '%' ? 0.005005 : unit ? 0.00500001 : 1e-8

export function infer(profile, observed, { rage = false, known = {}, quickReject = false } = {}) {
  let p = structuredClone(profile)
  const rows = available(p)
  const domains = {}
  p.up = {}
  for (const k of rows) {
    const high = upCap(p, k)
    if (Object.hasOwn(known, k)) {
      const v = known[k]
      if (!Number.isInteger(v) || v < 0 || v > high) throw Error('Check ' + upgrades[k][0] + '.')
      domains[k] = [v]
    } else domains[k] = Array.from({ length: high + 1 }, (_, i) => i)
    p.up[k] = domains[k].at(-1)
  }
  p = validate(p)
  // Allocations constrain bonus points and stat-cap unlocks, even if
  // the player still has unspent points.
  for (const k of [12, 45])
    if (domains[k]) {
      domains[k] = domains[k].filter((v) => {
        p.up[k] = v
        return (
          p.stats.every((x, i) => x <= caps(p)[i]) && p.stats.reduce((a, b) => a + b, 0) <= budget(p)
        )
      })
      p.up[k] = domains[k].at(-1)
    }
  const rules = []
  for (const [key, [label, unit, deps]] of Object.entries(readings)) {
    const target = observed[key]
    if (target === undefined || (key.startsWith('gleam') && !gleamingActive(p.asc, p.cards))) continue
    if (!Number.isFinite(target) || target < 0) throw Error('Check ' + label + '.')
    const ids = deps.filter((k) => domains[k])
    const tolerance = displayTolerance(unit)
    rules.push({ key, label, ids, lo: target - tolerance, hi: target + tolerance })
  }
  if (!rules.length) throw Error('Read a screenshot or enter a stat value.')
  rules.sort((a, b) => a.ids.length - b.ids.length)
  const conflicts = new Set()
  let quota = 24000
  let changed = true
  // All listed effects are non-decreasing for fixed points, cards and buffs.
  // Large constraints use safe bounds. Enumerate small products exactly.
  // Stopping early only leaves more values for manual review.
  for (let pass = 0; pass < 10 && changed && !conflicts.size; pass++) {
    changed = false
    for (const { key, ids, lo, hi } of rules) {
      const score = () => displayStat(player(p), key, rage)
      const bounds = (high) => {
        for (const k of ids) p.up[k] = domains[k].at(high ? -1 : 0)
      }
      bounds(false)
      const lower = score()
      bounds(true)
      const upper = score()
      if (lower > hi || upper < lo) {
        conflicts.add(key)
        if (quickReject) break
        continue
      }
      if (lower >= lo && upper <= hi) continue
      const free = ids.filter((k) => domains[k].length > 1)
      const size = free.reduce((prod, k) => prod * domains[k].length, 1)
      const allowed = new Map(free.map((k) => [k, new Set()]))
      if (size <= Math.min(2500, quota)) {
        quota -= size
        function enumerate(i) {
          if (i === free.length) {
            const v = score()
            if (v >= lo && v <= hi) for (const k of free) allowed.get(k).add(p.up[k])
            return
          }
          const k = free[i]
          for (const x of domains[k]) {
            p.up[k] = x
            enumerate(i + 1)
          }
        }
        enumerate(0)
      } else {
        for (const k of free) {
          for (const x of domains[k]) {
            bounds(false)
            p.up[k] = x
            if (score() > hi) break
            bounds(true)
            p.up[k] = x
            if (score() >= lo) allowed.get(k).add(x)
          }
        }
      }
      if (free.some((k) => !allowed.get(k).size)) {
        conflicts.add(key)
        if (quickReject) break
        continue
      }
      for (const k of free) {
        const next = domains[k].filter((x) => allowed.get(k).has(x))
        if (next.length < domains[k].length) changed = true
        domains[k] = next
      }
    }
  }
  const fixed = {},
    pending = []
  if (!conflicts.size)
    for (const k of rows) {
      if (domains[k].length === 1) fixed[k] = domains[k][0]
      else pending.push(k)
    }
  return { fixed, pending, domains, conflicts: [...conflicts] }
}
