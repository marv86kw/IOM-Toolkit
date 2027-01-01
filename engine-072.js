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

// The clock uses integer units of 50 ms. The estimated spawn probability
// applies once per eligible tile on a check, independent of swing speed.
const period = 16
const spawnChance = 0.02138
const open = 0, blue = 1, red = 2

// Resolve a due tap before rerolling the same tile. A red mark stays until
// the tile breaks. Return the first live target left on this board.
export function checkCrosshairs(slots, start, aim, rng, auto, tap) {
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
    if (tile.mark !== red && aim.next() < spawnChance)
      tile.mark = rng.next() < auto ? blue : red
  }
  return target
}

// Each build has its own clock and ability timers. The optional mask and
// phase reproduce observations with some abilities off or a partial cycle.
export function prepare(
  p,
  allocation = p.stats,
  averageRewards = false,
  { legacyGleamXP = false, carryCooldowns = true, abilityMask = 7, initialPhase = 0 } = {},
) {
  if (!Number.isInteger(initialPhase) || initialPhase < 0 || initialPhase >= period)
    throw Error('Invalid crosshair phase.')
  const a = player(p, allocation, { preciseCombat: true })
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
    mark: open,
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
  // Buff charges and marks reset at dig end. The next dig inherits the
  // clock remainder and any outstanding Flurry exit gap.
  let cooldowns = [0, 0, 0], carriedPhase = initialPhase, carriedGap = 0
  return function run(seed, onEnter, onBreak, onCast, onFinish) {
    const aim = a.auto ? new Rolls(seed ^ 0x3abe551e) : null
    const rng = new Rolls(seed)
    let stamina = a.stamina,
      speed = p.speed,
      seconds = 0,
      ticks = 0,
      phase = carriedPhase,
      gap = carriedGap,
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
        if (!(abilityMask & (1 << k))) continue
        if (timers[k] > 0) timers[k] -= dt
        if (timers[k] <= 0) {
          onCast?.(k, seconds)
          if (k === 0) rage += a.duration
          if (k === 1) {
            flurry += a.duration
            stamina = Math.min(a.stamina, stamina + a.flurryGain)
          }
          if (k === 2) quake += a.quakeHits
          // An instant recharge leaves one attack-second on the timer.
          timers[k] = rng.next() < a.instant ? 1 : a.cd[k]
        }
      }
    }
    let hit, angry, current
    function tap(tile) {
      const bonus = tapMultiplier(rng.next() < a.gold, a.goldMult, critical, angry)
      tile.hp -= Math.round(Math.max(1, (hit - tile.armor) * bonus))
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
          let target = i
          if (aim) {
            phase += dt * 20
            // A one-second swing can straddle two checks without Speed Mod.
            while (phase >= period) {
              phase -= period
              target = checkCrosshairs(slots, target, aim, rng, a.auto, tap)
            }
          }
          // A blue kill leaves the ordinary strike available for another
          // block on this stage. With no survivor it cannot spill into the next.
          if (target < 24) {
            const block = slots[path[target]]
            block.hp -= Math.round(Math.max(1, (hit - block.armor) * critical(angry)))
            stamina--
            if (rage > 0) rage--
            if (quake > 0) {
              quake--
              for (let j = target + 1; j < 24; j++) {
                const other = slots[path[j]]
                if (other.hp <= 0) continue
                other.hp -= Math.round(Math.max(1, (hit - other.armor) * 0.2 * critical(angry)))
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
    }
    onFinish?.(slots.every(b => b.hp <= 0) ? floor : floor - 1)
    return { floor, xp, seconds, counts, frags, speed, ticks }
  }
}
