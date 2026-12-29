// Read-only diagnostics. Neither the Digsite tooltip estimate nor display
// precision supplies credited amounts to the simulator.
import { player } from './player.js'
import { blockBase, blockRange } from './engine.js'
import { blockIDs, ores } from './tables.js'
import { measures, number } from './pilot-data.js'

export function blockChecks(p) {
  const a = player(p, p.stats, { preciseGains: true })
  const thousandth = (v) => Math.round(v * 1000) / 1000
  const xpReadout = (v) => (v > 100 ? Math.floor(v) : thousandth(v))
  const rows = []
  for (const [i, id] of blockIDs.entries()) {
    if (!blockRange(i, p.asc)) continue
    const { xp, frag } = blockBase(p, a, id)
    const cases = []
    for (const gleam of a.gleam > 0 ? [false, true] : [false]) {
      for (const mod of [false, true]) {
        const g = gleam ? a.gleamMult : 1
        // On a sparkling board the tooltip boosts fragments while showing
        // ordinary XP. Retain the earlier XP estimate for comparison.
        const x = xp * (mod ? a.xpMod : 1)
        cases.push({
          gleam,
          mod,
          xp: xpReadout(x),
          stackedXP: xpReadout(x * g),
          frag: thousandth(frag * g * (mod ? a.lootMod : 1)),
        })
      }
    }
    rows.push({ id, label: ores[i % 7] + ' T' + (1 + Math.floor(i / 7)), cases })
  }
  return { rows, gleam: a.gleam, multi: a.gleamMult, xpChance: a.xpChance, xpMod: a.xpMod }
}

// Envelope of two possible display rules applied consistently at both ends:
// nearest display step or truncation. Not a confidence interval.
export function interval(row, bank = false) {
  const start = number(row.before),
    end = number(row.after)
  if (!start || !end) return null
  const [lo, hi] = bank ? [end, start] : [start, end]
  const half = (lo.step + hi.step) / 2
  return [Math.max(0, row.delta - Math.max(half, lo.step)), row.delta + Math.max(half, hi.step)]
}
export function displayBounds(rows, key, rate) {
  const s = interval(rows.bank, true),
    gain = interval(rows[key])
  if (!s || !gain || gain[0] <= 0 || s[0] <= 0) return null
  return [100 * ((rate * s[0]) / 1000 / gain[1] - 1), 100 * ((rate * s[1]) / 1000 / gain[0] - 1)]
}

export function clockCheck(gains, asc) {
  const byKey = Object.fromEntries(gains.map((g) => [g.key, g]))
  const keys = measures.slice(0, asc ? 6 : 5)
  if (!byKey.xp || !keys.every((k) => byKey[k])) return null
  function pair(predicted, actual) {
    return { predicted, actual, error: actual > 0 ? 100 * (predicted / actual - 1) : null }
  }
  const sum = (field) => keys.reduce((s, k) => s + byKey[k][field], 0)
  const fragments = pair(sum('predicted'), sum('actual'))
  if (!fragments.predicted || !fragments.actual) return null
  return {
    fragments,
    ratio: pair(byKey.xp.predicted / fragments.predicted, byKey.xp.actual / fragments.actual),
  }
}
