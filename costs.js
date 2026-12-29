// Upgrade prices and empirical XP curve adapted from the MIT reference in NOTICE.txt.
import { upCap } from './player.js'
import { requiredStage, upgrades } from './tables.js'

// Currency index (0 = gems, 1–6 = fragment rarity), growth, then base by ascension.
const prices = {
  3: [0, 1.05, 300, 7500, 15000],
  4: [0, 1.05, 400, 10000, 20000],
  5: [0, 1.05, 500, 12500, 25000],
  9: [1, 1.2, 0.5, 2.5, 5],
  10: [1, 1.2, 0.75, 3.75, 7.5],
  11: [1, 1.2, 1, 5, 10],
  12: [1, 2, null, 7.25, 14.5],
  13: [1, 1.2, 2, 10, 20],
  14: [2, 1.2, 2, 10, 20],
  15: [2, 1.2, 3, 15, 30],
  16: [2, 1.2, 4.5, 22.5, 45],
  17: [2, 1.35, null, 37.5, 75],
  18: [2, 1.2, 6, 30, 60],
  19: [1, 1.2, null, null, 200],
  20: [3, 1.2, 3.5, 17.5, 35],
  21: [3, 1.2, 5, 25, 50],
  22: [3, 1.2, 7.5, 37.5, 75],
  23: [3, 1.2, 25, 125, 250],
  24: [3, 1.2, null, 175, 350],
  25: [1, 1.2, 100, 500, 1000],
  26: [2, 1.2, 50, 250, 500],
  27: [2, 1.35, null, null, 1000],
  28: [4, 1.2, 7, 35, 70],
  29: [4, 1.2, 9, 45, 90],
  30: [4, 1.2, 12, 60, 120],
  31: [4, 1.2, 15, 75, 150],
  32: [4, 1.2, null, 225, 450],
  33: [2, 1.2, 150, 750, 1500],
  34: [3, 1.2, null, null, 5000],
  35: [3, 1.2, 125, 625, 1250],
  36: [5, 1.2, 6, 30, 60],
  37: [5, 1.2, 10, 50, 100],
  38: [5, 1.2, 15, 75, 150],
  39: [5, 1.2, 20, 100, 200],
  40: [5, 1.2, null, 175, 350],
  41: [1, 1.2, 10000, 50000, 100000],
  42: [2, 1.2, 9000, 45000, 90000],
  43: [3, 1.2, 8000, 40000, 80000],
  44: [4, 1.2, 7000, 35000, 70000],
  45: [5, 1.2, 5000, 25000, 50000],
  46: [4, 1.2, null, null, 2500],
  47: [6, 1.2, null, 10, 20],
  48: [6, 1.2, null, 7.5, 15],
  49: [6, 1.2, null, 12.5, 25],
  50: [6, 1.2, null, 25, 50],
  51: [6, 2, null, 250, 500],
  52: [5, 1.2, null, null, 8000],
  53: [4, 1.2, null, 375, 750],
  54: [5, 1.2, null, 475, 950],
  55: [6, 1.2, null, null, 7500],
}
const abilities = [
  [0.1, 0.5, 1],
  [0.75, 3.75, 7.5],
  [1.5, 7.5, 15],
]

export const levelXP = (level) => 10 * 1.2 ** (level + 1)

export function nextPrice(p, id) {
  const rank = (p.up[id] || 0) + 1
  if (!Object.hasOwn(upgrades, id) || p.record < (requiredStage[id] || 0) || rank > upCap(p, id))
    return null
  if (id === 8) return { id, rank, currency: rank, cost: abilities[rank - 1][p.asc] }
  const [currency, growth, ...base] = prices[id]
  if (base[p.asc] === null) return null
  const raw = base[p.asc] * growth ** (rank - 1)
  const cost = currency
    ? Math.round(raw * 100) / 100
    : p.asc
      ? Math.round(raw)
      : Math.min(1000, Math.floor(raw))
  return { id, rank, currency, cost }
}

export function nextBuys(p) {
  return Object.keys(upgrades)
    .map((k) => nextPrice(p, +k))
    .filter(Boolean)
}
