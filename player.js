// Adapted from the MIT reference formulas. See NOTICE.txt.
import { upgrades, asc1, asc2, blocks, blockIDs } from './tables.js'

export function even(x) {
  const n = Math.floor(x)
  return x - n === 0.5 ? n + (n % 2) : Math.round(x)
}
// From OB26, exact halves round up. Allow for floating-point products
// landing just short of a half when combining multiple bonuses.
function halfUp(x) {
  const half = Math.floor(x) + 0.5
  return Math.abs(x - half) <= 2 * Number.EPSILON * Math.max(1, x)
    ? Math.ceil(half)
    : Math.round(x)
}
export const roundStatFor = (obelisk) => obelisk >= 26 ? halfUp : even

// Match round(x, 2) at binary half-cent boundaries.
export function cents(x) {
  const y = x * 100
  if (y - Math.floor(y) !== 0.5) return Math.round(y) / 100
  const [whole, frac] = x.toFixed(22).split('.')
  const s = BigInt(whole + frac),
    unit = 10n ** 20n
  const q = s / unit,
    r = s % unit
  return Number(q + (2n * r > unit || (2n * r === unit && q % 2n === 1n) ? 1n : 0n)) / 100
}
export const budget = (p) => p.level + (p.asc ? p.up[12] || 0 : 0)
export function caps(p) {
  // The stage 42 Mythic upgrade is available even before Ascension I.
  const add = p.up[45] === 1 ? upgrades[45][3] : 0
  return [
    50 + add,
    50 + add,
    25 + add,
    25 + add,
    25 + add,
    p.asc ? 10 + add : 0,
    p.asc === 2 ? 10 + add : 0,
  ]
}
export function upCap(p, id) {
  const i = Number(id)
  if ((!p.asc && asc1.includes(i)) || (p.asc < 2 && asc2.includes(i))) return 0
  return Math.min(upgrades[i][1], i <= 5 ? p.level + 4 : Infinity)
}
export function infernal(p) {
  const x = p.ext
  const own = blockIDs.filter((k) => p.cards[k] === 4).length
  // The imported external total already includes all applicable sources.
  const extra =
    x.infernalMulti ||
    (1 + (p.asc ? x.hades : 0) * 0.000045) *
      (1 + x.lynx * 0.0025) *
      (1 + (x.kromak ? x.gilded : 0) * 0.01) *
      (x.quest22 ? 1.02 : 1) *
      (x.dc17 ? 1.05 : 1) *
      (1 + (x.arcanaInfernal ?? 0) * 0.00555) *
      (x.bh29 ? 1.05 : 1)
  return (1 + 0.04 * own + 0.002 * x.totalInf) * extra
}

// Diggy Diggy Hole is passive once unlocked. Keep full precision through
// all multipliers. Only the display and historical callers use rounded gains.
export function diggyPassive(x) {
  if (!x.diggyUnlocked) return 0
  return 0.15 * (1 + x.diggyLevel * 0.05) * (1 + x.diggyPotency * 0.05)
}

export const obeliskMinimum = (asc) => (asc > 0 ? 66 : 0)

// A game export gives the level, but omits claim history. In Auto mode
// assume eligible rewards were claimed. Explicitly unclaimed always wins.
export function obeliskRewards(p) {
  const level = Math.max(obeliskMinimum(p.asc), p.ext.obelisk)
  return {
    level,
    fragment: level >= 38 && p.ext.ob38Claim !== 2,
    loot: level >= 66 && p.ext.ob66Claim !== 2,
  }
}

// The import solver uses the same underlying product.
export function fragmentValue(p, Per, gem, gain, dirt, legendary, reward) {
  const x = p.ext
  const cap = p.asc === 2 ? 0.75 : p.asc ? 0.5 : Infinity
  const fish = x.geoduck ? Math.min(cap, x.chests * 0.0025) : 0
  let frag = 1 + gem + gain + Per * 0.04
  frag *= (1 + (p.asc ? x.hestia * 0.0001 : 0)) * (1 + (1 + x.axolotl) * 0.03) * (1 + fish)
  frag *=
    (p.up[42] ? 1.25 : 1) *
    (x.archBundle ? 1.25 : 1) *
    (x.dc14 ? 1.1 : 1) *
    (1 + dirt) *
    (1 + legendary)
  frag *= (reward ? 1.05 : 1) * (x.founder >= 5 ? 1 + x.founder * 0.0075 : 1)
  frag *= 1 + diggyPassive(x)
  return frag
}

// The miner panel is rounded. Combat and credited payouts request the raw products.
export function player(p, stats = p.stats, { preciseGains = false, preciseCombat = false } = {}) {
  const ob = obeliskRewards(p)
  const roundStat = roundStatFor(ob.level)
  const [Str, Agi, Per, Int, Luck, Div, Corr] = stats
  const F = new Float64Array(56),
    H = new Float64Array(56)
  for (const [key, v] of Object.entries(p.up)) {
    const n = Number(key),
      level = Math.min(v, upCap(p, n))
    F[n] = upgrades[n][2] * level
    H[n] = upgrades[n][3] * level
  }
  const x = p.ext,
    B = {},
    multiplier = infernal(p)
  for (const k of blockIDs)
    B[k] =
      p.asc && p.cards[k] === 4 && (p.asc === 2 || k[k.length - 1] !== '4')
        ? blocks[k][4] * multiplier
        : 0
  const bonker = 1 + x.bonker * 0.01 * Math.min(p.record, 100)
  const stamina = roundStat(
    (100 + F[14] + F[23] + H[39] + F[3] + roundStat(B.leg4) + Agi * (5 + F[26])) *
      ((1 + H[28] + F[54]) * (1 - 0.03 * Corr)) *
      bonker *
      (1 + B.epic3),
  )
  const attack =
    F[9] +
    F[15] +
    F[20] +
    F[32] +
    F[49] +
    roundStat(B.rare2) +
    Str * (1 + F[25]) +
    Div * (2 + F[34]) +
    10
  const divine = 1 + B.div1
  const power = 1 + F[51] + F[36] + Str * (0.01 + F[47] + H[25]) + (0.06 + F[52]) * Corr
  const armorPen = roundStat(
    (F[10] + F[17] + H[36] + Per * (2 + H[33]) + roundStat(B.leg3)) *
      (1 + 0.03 * Int + F[29]) *
      (1 + B.rare3),
  )
  const critBase = 1 + H[13] + F[30] + (0.03 + H[47]) * Str
  const divChance = (0.02 + 0.01 * F[34]) * Div
  const mods = 1 + F[55] + Corr * (0.01 + H[52])
  const xp =
    (1 + F[4] + F[11] + F[21] + F[28] + H[51] + Int * (0.05 + F[35])) *
    (Math.max(1, F[45]) * (x.ascBundle ? 1.15 : 1) * (1 + B.dirt2))
  const frag = fragmentValue(p, Per, F[5], H[21], B.dirt3, B.leg1, ob.fragment)
  const cooldown = [1, 0.97, 0.94, 0.9, 1 - x.abilityPct / 100][x.ability]
  // Preserve display rounding for the stat panel, import solver and older engines.
  const multiplierValue = preciseCombat ? (v) => v : cents
  const adjust = (seconds) => {
    const raw = (seconds - 10 * x.avada) * cooldown
    return preciseCombat ? raw : Math.round(raw)
  }
  return {
    stamina,
    armorPen,
    damage: roundStat(attack * power * bonker * divine),
    rageDamage: roundStat(attack * (power + (0.2 + F[18])) * bonker * divine),
    crit: F[13] + 0.02 * Luck + 0.01 * Agi + B.com4,
    critMult: multiplierValue(1.5 * critBase * (1 + B.com1) * (1 + B.epic4)),
    rageCrit: multiplierValue(1.5 * (critBase * (1 + B.com1) * (1 + B.epic4) + (1 + F[18]))),
    superCrit: H[20] + F[37] + divChance + B.epic2 + B.com4,
    superMult: multiplierValue(2 * (1 + H[30] + F[53]) * (1 + B.com2)),
    ultra: H[37] + H[49] + B.com4,
    ultraMult: multiplierValue(3 * ((1 + F[40]) * (1 + B.com3))),
    auto: 0.05 * x.ascBundle + H[48] + H[54] + divChance + B.rare1,
    gold: F[48] + 0.005 * Luck + B.leg2,
    goldMult: multiplierValue(3 * (1 + B.epic1)),
    xp: preciseGains ? xp : cents(xp),
    frag: preciseGains ? frag : cents(frag),
    poly: 0.35 + F[41],
    xpChance: H[38] + H[4] + 0.002 * Luck + (0.003 + H[35]) * Int + F[24] + F[44] + B.div4,
    xpMod: (3 + F[38] + H[53]) * mods,
    lootChance:
      H[5] +
      F[24] +
      F[44] +
      0.02 * x.ascBundle +
      (ob.loot ? 0.02 : 0) +
      (0.003 + F[33]) * Per +
      0.002 * Luck +
      B.myth2 +
      B.div4,
    lootMod: (2 + F[16] + F[27]) * mods * (1 + B.dirt1) * (1 + B.rare4) * (x.ascBundle ? 1.1 : 1),
    speedChance: F[24] + F[44] + (0.002 + H[26]) * Agi + 0.002 * Luck + B.div4,
    speedGain: Math.round((10 + 15 * x.bonker) * mods),
    refundChance: H[3] + H[14] + F[24] + F[44] + H[40] + H[50] + 0.002 * Luck + B.myth3 + B.div4,
    refundGain: roundStat((3 + F[43] + H[23] + roundStat(B.div3)) * mods),
    gleam: p.asc ? F[19] + B.myth1 + B.div2 : 0,
    gleamMult: 3 * (1 + F[46]) * (1 + B.dirt4),
    instant: 0.03 * x.avada + F[39] + F[50] + B.myth4,
    duration: 5 + 5 * x.avada,
    flurryGain: 5 + F[22],
    quakeHits: 5 + F[31] + 5 * x.avada,
    skills: p.up[8] || 0,
    cd: [
      adjust(60 + H[18] + H[29] + H[32]),
      adjust(120 + H[22] + H[29] + H[32]),
      adjust(180 + H[29] + H[31] + H[32]),
    ],
  }
}
