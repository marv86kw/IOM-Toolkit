// Independent seeded implementation of the model described in NOTICE.txt.
import { blockIDs, blocks, distribution, layouts, unlocks } from './tables.js'
import { player, even } from './player-072.js'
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

function tierAt(f, k, asc) {
  const [min, t2, t3, t4] = unlocks[k]
  return f < min ? -1 : k + 7 * (f >= t4 && asc === 2 ? 3 : f >= t3 ? 2 : f >= t2 ? 1 : 0)
}

// The first and last possible floors account for scripted layouts.
// Some floors between the endpoints can still contain only other blocks.
export function blockRange(index, asc) {
  if (!asc && index % 7 === 6) return null
  const floors = []
  for (let f = 1; f <= 151; f++) {
    const layout = fixed[+(asc === 2)][f]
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

export function creditedBlock(p, a, id) {
  const base = blockBase(p, a, id)
  base.xp = Math.floor((base.xp + 1e-9) * 1000) / 1000
  if (base.xp > 100) base.xp = Math.floor(base.xp + 1e-9)
  base.frag = Math.round((base.frag + 1e-9) * 1000) / 1000
  return base
}

// Each prepared simulator represents one sequence of digs on a single build.
// New builds and independent trials start with a fresh set of cooldowns.
// The extra stream for targeting leaves each ordinary combat roll independent of
// how many blocks happen to be left when a crosshair lands.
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

export function prepare(
  p,
  allocation = p.stats,
  averageRewards = false,
  { legacyGleamXP = false, carryCooldowns = true } = {},
) {
  const a = player(p, allocation)
  // Conditional means are valid only for rolls that cannot change the dig.
  // Still consume each draw to preserve the exact world/combat sequence.
  const mean = (chance, multi) => 1 + Math.min(1, Math.max(0, chance)) * (multi - 1)
  const gleamMean = mean(a.gleam, a.gleamMult)
  // A Gleaming board boosts fragments. The XP icon still pays ordinary XP Mod.
  // Keep the previous XP rule only for the reference fixtures and Lab comparison.
  const xpMean = (legacyGleamXP ? gleamMean : 1) * mean(a.xpChance, a.xpMod)
  const fragMean = gleamMean * mean(a.lootChance, a.lootMod)
  const base = blockIDs.map((id) => creditedBlock(p, a, id))
  const levels = []
  function floorRules(f) {
    if (levels[f]) return levels[f]
    const fixedFloor = fixed[+(p.asc === 2)][f]
    const tier = unlocks.map((_, k) => tierAt(f, k, p.asc))
    // The reference doubles HP alone at 150 and applies both steps twice at 300.
    const hpSteps = [100, 150, 200, 250, 300, 300, 350, 400, 450, 500].filter((n) => f >= n).length
    const armorSteps = hpSteps - Number(f >= 150)
    return (levels[f] = {
      fixedFloor,
      tier,
      hp: 2 ** hpSteps,
      armor: 1.5 ** armorSteps,
      odds: chance[Math.min(f, 150)],
    })
  }
  const slots = Array.from({ length: 24 }, () => ({
    id: 0,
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
      if (id < 0) {
        b.hp = 0
        continue
      }
      const v = base[id]
      b.hp = even(v.hp * m.hp)
      b.armor = Math.max(0, v.armor * m.armor - a.armorPen)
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
  // Only timers persist. Active charges and buff durations are dig-local.
  let cooldowns = [0, 0, 0]
  return function run(seed, onEnter, onBreak, onCast, onFinish) {
    const aim = a.auto ? new Rolls(seed ^ 0x3abe551e) : null
    const rng = new Rolls(seed)
    let stamina = a.stamina,
      speed = p.speed,
      seconds = 0,
      ticks = 0,
      cross = 0,
      floor = 0,
      xp = 0
    let rage = 0,
      flurry = 0,
      quake = 0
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
        if (timers[k] > 0) timers[k] -= dt
        for (let chain = 0; timers[k] <= 0 && chain < 100; chain++) {
          onCast?.(k, seconds)
          if (k === 0) rage += a.duration
          if (k === 1) {
            flurry += a.duration
            stamina = Math.min(a.stamina, stamina + a.flurryGain)
          }
          if (k === 2) quake += a.quakeHits
          timers[k] = a.cd[k]
          if (rng.next() >= a.instant) break
          timers[k] = 0
        }
      }
    }
    while (stamina > 0) {
      if (++floor > 1000) throw Error('Run exceeds the tested stage range.')
      onEnter?.(floor, ticks)
      fill(floor, rng)
      for (let i = 0; i < 24 && stamina > 0; i++) {
        const b = slots[path[i]]
        if (b.hp <= 0) continue
        while (b.hp > 0 && stamina > 0) {
          const angry = rage > 0,
            hit = angry ? a.rageDamage : a.damage
          const dt = (speed > 0 ? 0.5 : 1) * (flurry > 0 ? 0.5 : 1)
          if (speed > 0) speed--
          // One timed swing spends one tick, even when an auto-tap finishes the block.
          ticks++
          seconds += dt
          cross += dt
          if (cross >= 3.5) {
            cross -= 3.5
            if (rng.next() < a.auto) {
              // An auto-tap can land away from the miner. Uniform selection
              // among intact blocks and the 3.5 s cadence are approximations.
              const target = pickTarget(slots, i, aim)
              const bonus = tapMultiplier(rng.next() < a.gold, a.goldMult, critical, angry)
              target.hp -= Math.max(1, (hit - target.armor) * bonus)
              if (target !== b && target.hp <= 0) collect(target)
              if (b.hp <= 0) {
                // Time still passed. The normal break path below pays this block once.
                tick(dt)
                break
              }
            }
          }
          tick(dt)
          b.hp -= Math.max(1, (hit - b.armor) * critical(angry))
          stamina--
          if (rage > 0) rage--
          if (quake > 0) {
            quake--
            for (let j = i + 1; j < 24; j++) {
              const other = slots[path[j]]
              if (other.hp <= 0) continue
              other.hp -= Math.max(1, (hit * 0.2 - other.armor) * critical(angry))
              if (other.hp <= 0) collect(other)
            }
          }
        }
        if (b.hp <= 0) collect(b)
      }
    }
    if (!Number.isFinite(xp + seconds + stamina) || seconds <= 0)
      throw Error('Invalid run. Check My Game.')
    if (carryCooldowns) cooldowns = timers
    onFinish?.(slots.every(b => b.hp <= 0) ? floor : floor - 1)
    return { floor, xp, seconds, counts, frags, speed, ticks }
  }
}
