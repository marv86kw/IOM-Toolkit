// Independent seeded implementation of the model described in NOTICE.txt.
import { blockIDs, blocks, distribution, layouts, unlocks } from './tables.js'
import { player, roundStatFor, obeliskRewards } from './player.js'
import { Rolls } from './random.js'

const path = [0, 1, 2, 3, 4, 5, 11, 10, 9, 8, 7, 6, 12, 13, 14, 15, 16, 17, 23, 22, 21, 20, 19, 18]
const fixed = layouts.map((set) =>
  Object.fromEntries(
    Object.entries(set).map(([n, layout]) => [
      n,
      (Array.isArray(layout) ? layout : Array(24).fill(layout)).map((id) => blockIDs.indexOf(id)),
    ]),
  ),
)
const chance = Array.from(
  { length: 151 },
  (_, f) => distribution.find(([start]) => f >= start)?.[1],
)

// Retain the exact 1.65x tier curve until after stage scaling. The armor
// in the reference table is rounded for display and loses half-point ties.
export function rawArmor(tierOne, tier) {
  return tierOne * [1000000, 1650000, 2722500, 4492125][tier - 1] / 1000000
}

export function stageFactors(f) {
  const steps = [100, 150, 200, 250, 300, 350, 400, 450, 500].filter(n => f >= n).length
  return { hp: 2 ** steps, armor: 1.5 ** (steps - Number(f >= 150)) }
}

function tierAt(f, k, asc) {
  const [min, t2, t3, t4] = unlocks[k]
  return f < min ? -1 : k + 7 * (f >= t4 && asc === 2 ? 3 : f >= t3 ? 2 : f >= t2 ? 1 : 0)
}

export function layoutFor(f, asc) {
  if (asc === 0 && (f === 74 || f === 99)) return undefined
  return fixed[+(asc === 2)][f]
}

// The first and last possible floors account for scripted layouts.
// Some floors between the endpoints can still contain only other blocks.
export function blockRange(index, asc) {
  if (!asc && index % 7 === 6) return null
  const floors = []
  for (let f = 1; f <= 151; f++) {
    const layout = layoutFor(f, asc)
    const possible = layout
      ? layout.some((id) => (!asc && id % 7 === 6 ? id - 1 : id) === index)
      : tierAt(f, index % 7, asc) === index
    if (possible) floors.push(f)
  }
  if (!floors.length) return null
  const last = floors.at(-1)
  return [floors[0], last === 151 ? Infinity : last]
}

// Card effects and the underlying game table are common to both displays.
export function blockBase(p, a, id) {
  const [hp, armor, xp, frag] = blocks[id]
  const level = id.endsWith('4') && p.asc < 2 ? 0 : p.cards[id] || 0
  const bonus = [0, 0.1, 0.2, a.poly, a.poly][level]
  return {
    hp: hp * (1 - bonus),
    armor,
    xp: xp * a.xp * (1 + bonus),
    frag: frag * a.frag * (1 + bonus),
  }
}

// Tooltips have limited precision. Credits retain the full product.
export const creditedBlock = blockBase

// Retained for callers replaying the single-target rule in v0.6.2.
export function pickTarget(slots, i, aim) {
  let target = slots[path[i]],
    remaining = 1
  for (let j = i + 1; j < path.length; j++) {
    const other = slots[path[j]]
    if (other.hp > 0 && aim.next() < 1 / ++remaining) target = other
  }
  return target
}

export function tapMultiplier(gold, goldMult, critical, angry) {
  return (gold ? goldMult : 1) * critical(angry)
}

// Units of 50 ms. Adding dt * 20 and retaining the remainder accounts
// for a check falling between attacks, including two checks on one swing.
export const checkPeriod = (asc) => [20, 18, 16][asc]
export const spawnChance = 22 / 1000
const open = 0, blue = 1, red = 2

// Stabilize representation noise on exact whole percentages only.
export function wholeChance(rate) {
  const pct = Math.max(0, Math.min(rate, 1)) * 100
  return Math.floor(pct + Number.EPSILON * Math.max(1, pct)) / 100
}

// Apply probability resolution once to each final chance, leaving the
// miner panel and reward multipliers alone. Only whole percentage points
// can pass the XP Mod check. Stabilize decimal ties before rounding.
function step(rate, units, adjust) {
  const x = Math.max(0, Math.min(rate, 1)) * units
  return adjust(x + 4 * Number.EPSILON * Math.max(1, x)) / units
}

export function forRolls(a) {
  return {
    ...a,
    crit: step(a.crit, 1000, Math.floor),
    superCrit: step(a.superCrit, 1000, Math.round),
    ultra: step(a.ultra, 1000, Math.floor),
    xpChance: step(a.xpChance, 100, Math.floor),
    lootChance: step(a.lootChance, 1000, Math.round),
    speedChance: step(a.speedChance, 1000, Math.floor),
    refundChance: step(a.refundChance, 1000, Math.round),
    gleam: step(a.gleam, 100, Math.floor),
    instant: step(a.instant, 100, Math.round),
    auto: wholeChance(a.auto),
    gold: wholeChance(a.gold),
  }
}

export function strikeDamage(value) {
  return Math.round(Math.max(0, value))
}

// Each global check pays waiting blue marks before rerolling their slot.
// Gold is attached to this mark. A red mark blocks future rolls.
export function checkCrosshairs(slots, start, aim, rng, auto, tap, gold = 0) {
  let target = 24
  for (let j = start; j < 24; j++) {
    const tile = slots[path[j]]
    if (tile.hp <= 0) continue
    if (tile.mark === blue) {
      tile.mark = open
      tap(tile)
      if (tile.hp <= 0) continue
    }
    if (target === 24) target = j
    if (tile.mark !== red && aim.next() < spawnChance) {
      tile.gold = rng.next() < gold
      tile.mark = rng.next() < auto ? blue : red
    }
  }
  return target
}

// On every attack, resolve blue marks only as far as the first survivor.
// A blue kill can redirect the ordinary strike within this board.
export function attackTarget(slots, start, tap) {
  for (let j = start; j < 24; j++) {
    const tile = slots[path[j]]
    if (tile.hp <= 0) continue
    if (tile.mark === blue) {
      tile.mark = open
      tap(tile)
    }
    if (tile.hp > 0) return j
  }
  return 24
}

// Each build has its own clock and ability timers. The optional mask and
// phase reproduce observations with some abilities off or a partial cycle.
export function prepare(
  p,
  allocation = p.stats,
  averageRewards = false,
  { legacyGleamXP = false, carryCooldowns = true, abilityMask = 7, initialPhase = 0 } = {},
) {
  const period = checkPeriod(p.asc)
  if (!Number.isInteger(period) || !Number.isInteger(initialPhase) || initialPhase < 0 || initialPhase >= period)
    throw Error('Invalid crosshair phase.')
  const a = forRolls(player(p, allocation, { preciseCombat: true, preciseGains: true }))
  const roundStat = roundStatFor(obeliskRewards(p).level)
  // Conditional means are valid only for rolls that cannot change the dig.
  // Still consume each draw to preserve the exact world/combat sequence.
  const mean = (chance, multi) => 1 + Math.min(1, Math.max(0, chance)) * (multi - 1)
  const gleamMean = mean(a.gleam, a.gleamMult)
  // A Gleaming board boosts fragments. The XP icon still pays ordinary XP Mod.
  // Keep the previous XP rule only for the reference fixtures and Lab comparison.
  const xpMean = (legacyGleamXP ? gleamMean : 1) * mean(a.xpChance, a.xpMod)
  const fragMean = gleamMean * mean(a.lootChance, a.lootMod)
  const base = blockIDs.map((id, j) => {
    const block = creditedBlock(p, a, id)
    block.armor = rawArmor(blocks[blockIDs[j % 7]][1], 1 + Math.floor(j / 7))
    return block
  })
  const levels = []
  function floorRules(f) {
    if (levels[f]) return levels[f]
    const fixedFloor = layoutFor(f, p.asc)
    const tier = unlocks.map((_, k) => tierAt(f, k, p.asc))
    return (levels[f] = {
      fixedFloor,
      tier,
      ...stageFactors(f),
      odds: chance[Math.min(f, 150)],
    })
  }
  const slots = Array.from({ length: 24 }, () => ({
    id: 0,
    mark: open,
    gold: false,
    hp: 0,
    armor: 0,
    xp: 0,
    frag: 0,
    refund: 0,
    speed: 0,
  }))
  function fill(f, rng) {
    const m = floorRules(f)
    const gleam = rng.next() < a.gleam ? a.gleamMult : 1
    for (let j = 0; j < 24; j++) {
      const b = slots[j]
      let id = -1
      if (m.fixedFloor) {
        id = m.fixedFloor[j]
        if (!p.asc && id % 7 === 6) id--
      } else {
        for (let k = p.asc ? 6 : 5; k >= 0; k--) {
          if (m.tier[k] >= 0 && rng.oneIn(m.odds[k])) {
            id = m.tier[k]
            break
          }
        }
      }
      b.id = id
      b.mark = open
      b.gold = false
      if (id < 0) {
        b.hp = 0
        continue
      }
      const v = base[id]
      b.hp = roundStat(v.hp * m.hp)
      b.armor = Math.max(0, roundStat(v.armor * m.armor) - a.armorPen)
      b.xp = v.xp * (rng.next() < a.xpChance ? a.xpMod : 1) * (legacyGleamXP ? gleam : 1)
      b.frag = v.frag * (rng.next() < a.lootChance ? a.lootMod : 1) * gleam
      if (averageRewards) {
        b.xp = v.xp * xpMean
        b.frag = v.frag * fragMean
      }
      b.refund = rng.next() < a.refundChance ? a.refundGain : 0
      b.speed = rng.next() < a.speedChance ? a.speedGain : 0
    }
  }
  // A fresh board clears marks. Consecutive digs in this build keep active
  // abilities as well as cooldowns, the clock remainder and the Flurry gap.
  let cooldowns = [0, 0, 0], carriedPhase = initialPhase, carriedGap = 0
  let carriedRage = 0, carriedFlurry = 0, carriedQuake = 0
  return function run(seed, onEnter, onBreak, onCast, onFinish) {
    const aim = new Rolls(seed ^ 0x3abe551e)
    const rng = new Rolls(seed)
    let stamina = a.stamina,
      speed = p.speed,
      seconds = 0,
      ticks = 0,
      phase = carriedPhase,
      gap = carriedGap,
      floor = 0,
      xp = 0
    let rage = carriedRage,
      flurry = carriedFlurry,
      quake = carriedQuake
    const timers = cooldowns.slice(),
      frags = new Float64Array(7),
      counts = new Uint32Array(28)
    function collect(b) {
      xp += b.xp
      frags[b.id % 7] += b.frag
      counts[b.id]++
      stamina = Math.min(a.stamina, stamina + b.refund)
      speed += b.speed
      // Opt-in timing for offline partial-window tests, with no extra rolls.
      onBreak?.(seconds, b.id, b.xp, b.frag)
    }
    function critical(angry) {
      if (rng.next() >= a.crit) return 1
      let mult = angry ? a.rageCrit : a.critMult
      if (rng.next() < a.superCrit) {
        mult *= a.superMult
        if (rng.next() < a.ultra) mult *= a.ultraMult
      }
      return mult
    }
    function tick(dt) {
      flurry = Math.max(0, flurry - dt)
      for (let k = 0; k < a.skills; k++) {
        if (!(abilityMask & (1 << k))) continue
        if (timers[k] > 0) timers[k] -= dt
        if (timers[k] <= 0) {
          if (k === 0) rage += a.duration
          if (k === 1) {
            flurry += a.duration
            stamina = Math.min(a.stamina, stamina + a.flurryGain)
          }
          if (k === 2) quake += a.quakeHits
          // Report the remaining strikes or attack seconds after this cast.
          onCast?.(k, seconds, k === 0 ? rage : k === 1 ? flurry : quake)
          // An instant recharge leaves one attack-second on the timer.
          timers[k] = rng.next() < a.instant ? 1 : a.cd[k]
        }
      }
    }
    let hit, angry, current
    function tap(tile) {
      const bonus = tapMultiplier(tile.gold, a.goldMult, critical, angry)
      tile.hp -= strikeDamage((hit - tile.armor) * bonus)
      if (tile !== current && tile.hp <= 0) collect(tile)
    }
    while (stamina > 0) {
      if (++floor > 1000) throw Error('Run exceeds the tested stage range.')
      onEnter?.(floor, ticks)
      fill(floor, rng)
      for (let i = 0; i < 24 && stamina > 0; i++) {
        const b = slots[path[i]]
        if (b.hp <= 0) continue
        current = b
        while (b.hp > 0 && stamina > 0) {
          angry = rage > 0
          hit = angry ? a.rageDamage : a.damage
          const fast = flurry > 0
          const dt = (speed > 0 ? 0.5 : 1) * (fast ? 0.5 : 1)
          if (speed > 0) speed--
          ticks++
          // A Flurry cast advances the next swing. The first ordinary swing
          // after expiry waits that extra interval. Both advance combat time.
          seconds += gap < 0 ? 0 : dt + gap
          gap = 0
          phase += dt * 20
          // A one-second swing can straddle two checks without Speed Mod.
          while (phase >= period) {
            phase -= period
            checkCrosshairs(slots, i, aim, rng, a.auto, tap, a.gold)
          }
          const target = attackTarget(slots, i, tap)
          // A blue kill leaves the ordinary strike available for another
          // block on this stage. With no survivor it cannot spill into the next.
          if (target < 24) {
            const block = slots[path[target]]
            block.hp -= strikeDamage((hit - block.armor) * critical(angry))
            stamina--
            if (rage > 0) rage--
            if (quake > 0) {
              quake--
              for (let j = target + 1; j < 24; j++) {
                const other = slots[path[j]]
                if (other.hp <= 0) continue
                other.hp -= strikeDamage((hit - other.armor) * 0.2 * critical(angry))
                if (other.hp <= 0) collect(other)
              }
            }
            if (block !== b && block.hp <= 0) collect(block)
          }
          // A newly cast ability first affects the following strike.
          tick(dt)
          if (!fast && flurry > 0) gap = -dt / 2
          if (fast && !flurry) gap = dt
        }
        if (b.hp <= 0) collect(b)
      }
    }
    if (!Number.isFinite(xp + seconds + stamina) || seconds <= 0)
      throw Error('Invalid run. Check My Game.')
    if (carryCooldowns) {
      cooldowns = timers
      carriedPhase = phase
      carriedGap = gap
      // Enrage and Quake count remaining strikes. Flurry uses attack time.
      // The cast already granted its stamina, so resuming grants nothing.
      carriedRage = rage
      carriedFlurry = flurry
      carriedQuake = quake
    }
    // The last stamina hit can advance the record. Do not generate another
    // board or consume a draw. Finish continues to report stages cleared.
    const cleared = slots.every(b => b.hp <= 0)
    if (cleared) {
      floor++
      onEnter?.(floor, ticks)
    }
    onFinish?.(floor - 1)
    return { floor, xp, seconds, counts, frags, speed, ticks }
  }
}
