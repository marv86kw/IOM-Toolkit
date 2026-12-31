// Source tables and fixed-build assumptions are documented in DINO.md.
import { prepare } from './engine.js'
import { validate } from './profile.js'
import { budget, caps } from './player.js'
import { generate, neighbors, compare } from './search.js'
import { Rolls } from './random.js'
import { ores } from './tables.js'

// Index by destination rank, before Pet Quest Requirement reductions.
export const rankXP = [0, 925, 1665, 2995, 5395, 9710, 17480, 31460, 56630, 101935, 183480, 330270]

// In game-export order. Each row is [name, rarity, base cap, cap per rank].
export const idols = [
  ['Athena', 1, 500],
  ['Cassandra', 1, 150],
  ['Demeter', 1, 100],
  ['Eros', 1, 50],
  ['Hera', 1, 3],
  ['Apollo', 2, 500],
  ['Iris', 2, 100],
  ['Minos', 2, 5],
  ['Leto', 2, 10],
  ['Poseidon', 2, 20],
  ['Pandora', 3, 500],
  ['Cephalus', 3, 100],
  ['Dionysus', 3, 5],
  ['Andromeda', 4, 300],
  ['Nyx', 4, 20],
  ['Castor', 4, 5],
  ['Zeus', 5, 150],
  ['Atlas', 5, 10],
  ['Xanthe', 5, 5],
  ['Astraeus', 1, 500, 50],
  ['Chione', 2, 300, 50],
  ['Talos', 3, 750],
  ['Aphrodite', 4, 500, 30],
  ['Tethys', 5, 500, 30],
  // A1 and A2 share rarity groups. Hestia and Hades occupy slots 24 and 34.
  ['Hestia', 1, 3000],
  ['Hermes', 1, 1000],
  ['Ares', 2, 5000],
  ['Theseus', 2, 3000],
  ['Hephaestus', 3, 3000],
  ['Mnemosyne', 3, 5000],
  ['Hyperion', 4, 2500],
  ['Themis', 4, 5000],
  ['Cronus', 5, 2000],
  ['Charon', 5, 3000],
  ['Hades', 6, 6666],
  ['Prometheus', 6, 1000],
  ['Sisyphus', 6, 7777],
]
export const idolSlots = (asc) =>
  idols.flatMap((_, i) => (i < 24 || asc === 2 || (asc === 1 && i <= 34 && i % 2 === 0) ? [i] : []))
export function idolCap(i, rank, extra = 0) {
  const [, , base, per = 0] = idols[i]
  // One increment on unlock, then one per rank. This also reproduces
  // the wiki's upper limits of 1,100 / 900 / 860 before Exchange bonuses.
  return base + per * (1 + rank) + (i === 22 ? extra : 0)
}

function whole(n, min, max, name) {
  if (!Number.isSafeInteger(n) || n < min || n > max) throw Error('Check ' + name + '.')
}
export function neededXP({ rank, xp, reduction = 0, next }, target) {
  whole(rank, 1, 11, 'your Dino rank')
  whole(target, 1, 11, 'the target rank')
  if (target <= rank) return 0
  if (!Number.isFinite(reduction) || reduction < 0 || reduction >= 100)
    throw Error('Check the quest reduction.')
  const cost = (dest) => Math.max(1, Math.round(rankXP[dest] * (1 - reduction / 100)))
  const first = next ?? cost(rank + 1)
  whole(first, 1, 10000000, 'the XP target')
  whole(xp, 0, first - 1, 'current XP and the next rank requirement')
  let total = first - xp
  for (let i = rank + 2; i <= target; i++) total += cost(i)
  return total
}
export function idolDemand({ asc, owned, balances, extra = 0 }, rank) {
  whole(asc, 0, 2, 'Ascension')
  whole(rank, 1, 11, 'your Dino rank')
  whole(extra, 0, 1000, 'the extra Aphrodite cap')
  const rows = ores
    .slice(1, asc ? 7 : 6)
    .map((name, i) => ({ name, left: 0, balance: balances[i], missing: 0 }))
  for (const i of idolSlots(asc)) {
    const r = rows[idols[i][1] - 1]
    if (owned[i] == null) {
      r.missing++
      continue
    }
    whole(owned[i], 0, 1000000, idols[i][0])
    r.left += Math.max(0, idolCap(i, rank, extra) - owned[i])
  }
  for (const row of rows) {
    if (!Number.isFinite(row.balance) || row.balance < 0)
      throw Error('Check ' + row.name + ' fragments.')
    // Tokens change owned levels without raising the next price. Use the
    // late-game ceiling as an upper budget, never infer a price from ownership.
    row.need = row.missing ? null : Math.max(0, 999 * row.left - row.balance)
  }
  return rows
}
export function waiting(rate, amount) {
  return amount == null
    ? null
    : amount === 0
      ? 0
      : rate > 0
        ? Math.ceil((1000 * amount) / rate)
        : Infinity
}
export function project(s, build, target) {
  const rank = Math.max(target, s.rank)
  const xp = neededXP(s, rank)
  const quest = waiting(build.rate, xp)
  const rows = idolDemand(s, rank).map((r, i) => ({
    ...r,
    rate: build.frags[i],
    ticks: waiting(build.frags[i], r.need),
  }))
  const complete = rows.every((r) => r.ticks != null)
  const farm = complete ? Math.max(...rows.map((r) => r.ticks)) : null
  const both = complete ? Math.max(quest, farm) : null
  const limiting =
    both == null
      ? null
      : both === 0
        ? 'Done'
        : both === quest
          ? 'Dino XP'
          : rows.find((r) => r.ticks === farm).name
  return { rank, xp, quest, rows, farm, both, limiting }
}
export function hours(ticks, income, basis, build) {
  if (ticks === 0) return 0
  if (ticks == null || !(income > 0)) return null
  return (ticks * (basis === 'seconds' ? build.secondsPerTick : 1)) / income
}
// A full clear of stage 110 is the first point, even at exactly zero stamina.
export const firstDinoStage = 110
export const clearsXP = (cleared) => Math.max(0, cleared - firstDinoStage + 1)

// Keep the Dino accounting separate from the standard result. Empty slots make
// the number of broken blocks insufficient to detect the last complete board.
export function dinoRuns(game, stats, average = true) {
  const run = prepare(game, stats, average)
  let cleared
  const record = count => { cleared = count }
  return seed => {
    const result = run(seed, undefined, undefined, undefined, record)
    return { ...result, cleared }
  }
}

export function measureDino(p, stats, n, seed, keep = false) {
  const game = { ...p }
  const run = dinoRuns(game, stats)
  let ticks = 0,
    seconds = 0,
    xp = 0,
    cleared = 0,
    hits = 0,
    peak = 0
  const loot = Array(6).fill(0),
    units = [],
    times = []
  for (let i = 0; i < n; i++) {
    const r = run((seed + i) >>> 0)
    game.speed = r.speed
    const reward = clearsXP(r.cleared)
    if (keep) {
      units.push(reward)
      times.push(r.ticks / 1000)
    }
    ticks += r.ticks
    seconds += r.seconds
    xp += reward
    hits += Number(reward > 0)
    peak = Math.max(peak, r.cleared)
    cleared += r.cleared
    for (let j = 0; j < 6; j++) loot[j] += r.frags[j + 1]
  }
  const rate = (xp * 1000) / ticks
  return {
    stats,
    n,
    rate,
    avg: cleared / n,
    peak,
    hit: hits / n,
    ticks: ticks / n,
    secondsPerTick: seconds / ticks,
    frags: loot.map((x) => (x * 1000) / ticks),
    ...(keep ? { units, times, exposure: ticks / (1000 * n), score: rate } : {}),
  }
}

// Include the common Luck/Strength/Agility split. Test stamina-heavy and
// damage-heavy alternatives, then move points around the best allocations.
function seeds(p, rng) {
  const set = generate(p, 55, () => rng.next())
  const limits = caps(p)
  for (const order of [
    [4, 0, 1],
    [4, 1, 0],
    [4, 5, 0, 1],
    [5, 0, 4, 1],
    [4, 0, 5, 1],
    [0, 4, 1],
    [0, 1, 4],
  ]) {
    const stats = limits.map(() => 0)
    let left = budget(p)
    for (const i of new Set([...order, 0, 1, 2, 3, 4, 5, 6])) {
      stats[i] = Math.min(left, limits[i])
      left -= stats[i]
    }
    set.push(stats)
  }
  return set
}
const efficient = (a, b) => b.rate - a.rate || b.avg - a.avg
const deep = (a, b) => b.avg - a.avg || b.rate - a.rate
export function dinoSearch({ profile, seed = 21670, n = 600, only = false }, notify = () => {}) {
  const p = validate(profile)
  whole(n, 100, 10000, 'the simulation count')
  whole(seed, 0, 0xffffffff, 'the seed')
  if (only)
    return {
      current: measureDino(p, p.stats, n, seed + 100000),
      only: true,
      tested: 1,
      n,
      seed,
    }
  const tested = new Set()
  const evaluate = (group, count, offset) => {
    const distinct = new Map(group.map((a) => [a.join(','), a]))
    const list = []
    for (const [k, stats] of distinct) {
      tested.add(k)
      list.push(measureDino(p, stats, count, seed + offset))
    }
    return list
  }
  const shortlist = (list, k) =>
    [...list.slice().sort(efficient).slice(0, k), ...list.slice().sort(deep).slice(0, k)].map(
      (r) => r.stats,
    )
  notify('Checking common builds')
  const initial = evaluate(seeds(p, new Rolls(seed)), 8, 0)
  notify('Comparing stat changes')
  const near = neighbors(shortlist(initial, 3), p, 99, [5, 10, 2])
  const fine = evaluate([...near, p.stats], 14, 1000)
  const local = neighbors(shortlist(fine, 3), p, 84, [1, 2])
  const last = evaluate([...local, p.stats], 20, 2000)
  const finalists = evaluate([...shortlist(last, 5), ...shortlist(fine, 3), p.stats], 90, 3000)
  const best = finalists.slice().sort(efficient)[0]
  const push = finalists.slice().sort(deep)[0]
  notify('Checking finalists on fresh digs')
  const sample = (stats) => measureDino(p, stats, n, seed + 100000, true)
  const current = sample(p.stats)
  const pick = best.rate ? sample(best.stats) : current
  const depth = sample(push.stats)
  const comparison = compare(current, pick, 'dino')
  const vsDepth = compare(depth, pick, 'dino')
  const summary = ({ units, times, exposure, score, ...rest }) => rest
  return {
    current: summary(current),
    pick: summary(pick),
    depth: summary(depth),
    comparison,
    vsDepth,
    tested: tested.size,
    n,
    seed,
  }
}
