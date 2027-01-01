// Joint inference operates on one import. No probabilistic defaults or network calls.
import { available, infer, readings, displayStat, displayTolerance, gleamingActive } from './infer.js'
import { player, upCap, infernal, fragmentValue, cents, obeliskRewards } from './player.js'
import { upgrades, blocks } from './tables.js'
import { external } from './profile.js'

const range = (start, end) => Array.from({ length: end - start + 1 }, (_, i) => start + i)
const unique = (a) => [...new Set(a)].sort((a, b) => a - b)
export const bonusKeys = [
  'totalInf',
  'ascBundle',
  'ob66Claim',
  'founder',
  'chests',
  'archBundle',
  'dc14',
  'ob38Claim',
  'rage',
]
export const titleOf = (k) => (k === 'rage' ? 'Enrage active' : external[k][0])
export function displayAnswer(k, v) {
  if (k === 'rage' || external[k][1] === 1) return v ? 'Yes' : 'No'
  if (k.endsWith('Claim')) return ['Auto', 'Claimed', 'Unclaimed'][v]
  return String(v)
}

export function minimumAscension(cards, scan) {
  return Object.entries(cards).reduce(
    (min, [k, v]) =>
      Math.max(min, v && k.endsWith('4') ? 2 : v && (v === 4 || k.startsWith('div')) ? 1 : 0),
    // Infernal Mythic I and Divine II can already grant Gleaming in A1.
    scan?.gleamMult > 3 ? 2 : scan?.gleam > 0 ? (gleamingActive(1, cards) ? 1 : 2) : 0,
  )
}

// A different ascension invalidates old upgrade locks and point allocations.
// Preserve account bonuses and only grades valid in the new tier.
export function resetProgress(p, asc) {
  p.asc = asc
  p.stats = Array(7).fill(0)
  p.up = {}
  p.pending = []
  p.level = p.record = 1
  p.speed = 0
  for (const k of Object.keys(p.cards)) {
    if ((!asc && k.startsWith('div')) || (asc < 2 && k.endsWith('4'))) delete p.cards[k]
    else if (!asc && p.cards[k] === 4) delete p.cards[k]
  }
}

export function savedAnswers(p, prior, domains, known) {
  const reuse = {}
  if (!prior || prior.asc !== p.asc || prior.level > p.level) return reuse
  for (const k of available(p)) {
    if (k in known || prior.pending?.includes(k) || !Object.hasOwn(prior.up, k)) continue
    if (domains[k]?.length > 1 && domains[k].includes(prior.up[k])) reuse[k] = prior.up[k]
  }
  return reuse
}

// Binary search the full allowed interval, including both rounding boundaries.
// Epic I is independent of upgrades. Never replace a missing total by the grid count.
function infernalRange(p, obs, auto) {
  const own = Object.values(p.cards).filter((v) => v === 4).length
  if (!own || !auto.has('totalInf')) return [p.ext.totalInf]
  if (obs.goldMult == null || p.cards.epic1 !== 4) return null
  const q = { ...p, ext: { ...p.ext }, up: {} }
  function firstAbove(value) {
    let a = own,
      b = external.totalInf[1] + 1
    while (a < b) {
      const mid = (a + b) >> 1
      q.ext.totalInf = mid
      if (player(q).goldMult < value) a = mid + 1
      else b = mid
    }
    return a
  }
  const lo = firstAbove(obs.goldMult - 0.00500001),
    end = firstAbove(obs.goldMult + 0.00500001)
  if (end - lo > 12) return null
  return range(lo, end - 1)
}

// Entropy of each answer over surviving possibilities, not a confidence score.
function bits(values) {
  const freq = new Map()
  for (const v of values) freq.set(v, 1 + (freq.get(v) || 0))
  let h = 0
  for (const n of freq.values()) h -= (n / values.length) * Math.log2(n / values.length)
  return h
}

function fragmentCandidates(p, domains, target, auto) {
  const q = { ...p, ext: { ...p.ext }, up: {} },
    x = q.ext
  const multi = infernal(p)
  const bonus = (k) => (p.asc && p.cards[k] === 4 ? blocks[k][4] * multi : 0)
  const dirt = bonus('dirt3'),
    leg = bonus('leg1')
  const test = (gem, gain) =>
    fragmentValue(
      q,
      p.stats[2],
      gem * upgrades[5][2],
      gain * upgrades[21][3],
      dirt,
      leg,
      obeliskRewards(q).fragment,
    )
  const unknown = auto.has('chests') && x.geoduck
  const cap = p.asc === 2 ? 300 : p.asc ? 200 : external.chests[1]
  const options = (name, list) => (auto.has(name) ? list : [x[name]])
  const rows = []
  for (const founder of options('founder', range(0, 13)))
    for (const archBundle of options('archBundle', [0, 1]))
      for (const dc14 of options('dc14', [0, 1]))
        for (const ob38Claim of options('ob38Claim', [1, 2]))
          for (const mult of domains[42] || [0]) {
            Object.assign(x, { founder, archBundle, dc14, ob38Claim })
            q.up[42] = mult
            for (const gem of domains[5] || [0])
              for (const gain of domains[21] || [0]) {
                // Invert the linear chest bonus, then verify every integer inside
                // the interval with the simulator's exact two-decimal display.
                let lo = x.chests,
                  hi = x.chests
                if (unknown) {
                  x.chests = 0
                  const base = test(gem, gain)
                  lo = Math.max(0, Math.ceil(((target - 0.00500001) / base - 1) * 400))
                  hi = Math.min(cap, Math.floor(((target + 0.00500001) / base - 1) * 400))
                }
                for (let c = lo; c <= hi; c++) {
                  x.chests = c
                  if (Math.abs(cents(test(gem, gain)) - target) > 0.00500001) continue
                  rows.push({ founder, archBundle, dc14, ob38Claim, chests: c })
                  if (rows.length > 12000) return null
                }
              }
          }
  return rows
}

function split(candidates, keys, cap) {
  const differing = keys.filter((k) => candidates.some((r) => r[k] !== candidates[0][k]))
  const ranked = differing
    .map((k) => [k, bits(candidates.map((r) => r[k]))])
    .sort((a, b) => b[1] - a[1])
  if (!ranked.length) return null
  const field = ranked[0][0]
  const values = unique(candidates.map((r) => r[field]))
  return { field, values, cap: field === 'chests' && values.includes(cap) ? cap : null }
}

// Evaluate the effect of one answer on its neighbors. For small linked
// constraints count valid assignments, for larger ones use shared readings.
export function rankQuestions(p, obs, outcome, rage) {
  const { pending, domains, fixed } = outcome
  const ranks = new Map(pending.map((k) => [k, 0]))
  const q = { ...p, up: { ...fixed } }
  let budget = 3200
  for (const [key, [, unit, ids]] of Object.entries(readings)) {
    if (obs[key] == null || (key.startsWith('gleam') && !gleamingActive(p.asc, p.cards))) continue
    const group = ids.filter((k) => ranks.has(k))
    if (group.length < 2) continue
    const n = group.reduce((v, k) => v * domains[k].length, 1)
    if (n > budget) {
      for (const k of group) ranks.set(k, ranks.get(k) + 1 / domains[k].length)
      continue
    }
    budget -= n
    const counts = group.map(() => [])
    function visit(i) {
      if (i < group.length) {
        const k = group[i]
        for (const v of domains[k]) {
          q.up[k] = v
          visit(i + 1)
        }
      } else if (
        Math.abs(displayStat(player(q), key, rage) - obs[key]) <= displayTolerance(unit)
      ) {
        group.forEach((k, j) => counts[j].push(q.up[k]))
      }
    }
    visit(0)
    group.forEach((k, i) => {
      const information = bits(counts[i])
      if (counts[i].length && counts[i].length < n) ranks.set(k, ranks.get(k) + information)
    })
  }
  return [...pending].sort(
    (a, b) => ranks.get(b) - ranks.get(a) || domains[a].length - domains[b].length || a - b,
  )
}

// During the wizard, chest or Founder answers cannot change non-fragment readings.
// Reuse those reductions within this worker only. Other evidence changes the key.
function otherReadings(p, obs, known, rage, cache) {
  if (!cache) return infer(p, obs, { known, rage, quickReject: true })
  const { chests, founder, archBundle, dc14, ob38Claim, ...rest } = p.ext
  const key = JSON.stringify([{ ...p, ext: rest }, obs, known, rage])
  if (cache.has(key)) return cache.get(key)
  const result = infer(p, obs, { known, rage, quickReject: true })
  if (cache.size >= 96) cache.delete(cache.keys().next().value)
  cache.set(key, result)
  return result
}

// Diagnose all independently impossible readings together. A trial with
// Enrage off can flag both damage rows even though they fit with it on.
// Use both extremes of every unresolved bonus and rank. These are outer
// bounds only, never replacements for the player's readings or answers.
function conflictReview(p, obs, { known = {}, unknown = [], rage = false }, result) {
  const auto = new Set(unknown)
  const active = available(p)
  const own = Object.values(p.cards).filter((v) => v === 4).length
  const totals = infernalRange(p, obs, auto)
  const limit = (upper) => {
    const up = Object.fromEntries(active.map((id) => [
      id, known[id] ?? (upper ? upCap(p, id) : 0),
    ]))
    const ext = { ...p.ext }
    for (const key of bonusKeys) {
      if (key === 'rage' || !auto.has(key)) continue
      if (key.endsWith('Claim')) ext[key] = upper ? 1 : 2
      else if (key === 'totalInf')
        ext[key] = totals?.at(upper ? -1 : 0) ?? (upper ? external.totalInf[1] : own)
      else ext[key] = upper ? external[key][1] : 0
    }
    const a = player({ ...p, up, ext })
    return (key) => displayStat(a, key, auto.has('rage') ? upper : rage)
  }
  const low = limit(false), high = limit(true)
  const conflicts = [], conflictHints = {}
  for (const [key, [, unit]] of Object.entries(readings)) {
    if (obs[key] == null || (key.startsWith('gleam') && !gleamingActive(p.asc, p.cards))) continue
    const tolerance = displayTolerance(unit)
    const lo = low(key) - tolerance, hi = high(key) + tolerance
    if (obs[key] >= lo && obs[key] <= hi) continue
    conflicts.push(key)
    conflictHints[key] = { min: Math.ceil(lo * 100) / 100, max: Math.floor(hi * 100) / 100 }
  }
  // Linked readings can conflict even when each falls within its own bounds.
  return conflicts.length ? { ...result, conflicts, conflictHints } : result
}

export function solveImport(input, obs, options = {}, cache = null) {
  const result = searchImport(input, obs, options, cache)
  return result.conflicts?.length ? conflictReview(input, obs, options, result) : result
}

function searchImport(
  input,
  obs,
  { unknown = [], known = {}, rage = false } = {},
  cache = null,
) {
  const auto = new Set(unknown)
  const p = structuredClone(input)
  const ob = obeliskRewards(p)
  if (ob.level < 38) auto.delete('ob38Claim')
  if (ob.level < 66 || obs.lootChance == null) auto.delete('ob66Claim')
  if (!p.ext.geoduck) auto.delete('chests')
  if (obs.critMult == null && obs.damage == null) auto.delete('rage')
  if (![obs.xp, obs.auto, obs.lootMod, obs.lootChance].some(Number.isFinite)) auto.delete('ascBundle')
  if (!Object.values(p.cards).includes(4)) auto.delete('totalInf')
  if (obs.frag == null)
    for (const k of ['chests', 'founder', 'dc14', 'archBundle', 'ob38Claim']) auto.delete(k)
  if (!auto.size) return resolveLevels(p, obs, rage, known, {})
  const totals = infernalRange(p, obs, auto)
  if (!totals)
    return {
      question: { field: 'totalInf', min: Object.values(p.cards).filter((v) => v === 4).length },
    }
  if (!totals.length) return { conflicts: ['goldMult'] }
  const alternatives = (k, choices) => (auto.has(k) ? choices : [p.ext[k]])
  const { frag, ...other } = obs
  const part = Object.keys(other).length ? other : obs
  const survivors = []
  let failed
  if (Object.keys(other).length) {
    for (const totalInf of totals)
      for (const ascBundle of alternatives('ascBundle', [0, 1]))
        for (const ob66Claim of alternatives('ob66Claim', [1, 2]))
          for (const state of auto.has('rage') ? [false, true] : [rage]) {
            const ext = { ...p.ext, totalInf, ascBundle, ob66Claim }
            const result = otherReadings({ ...p, ext }, part, known, state, cache)
            if (!result.conflicts.length)
              survivors.push({ totalInf, ascBundle, ob66Claim, rage: +state, result })
            else failed ??= result
          }
    if (!survivors.length) {
      // A failed trial with a speculative buff is never a diagnosis.
      // Prefer the player's own readings for the mismatch screen.
      const baseline = infer({ ...p, ext: { ...p.ext, totalInf: totals[0] } }, part, { known, rage })
      return baseline.conflicts.length ? baseline : failed
    }
  } else if (!Object.keys(obs).length) throw Error('Read a screenshot or enter a stat value.')
  else if (totals.length !== 1) return { question: { field: 'totalInf', values: totals } }
  const cap = p.asc === 2 ? 300 : p.asc ? 200 : external.chests[1]
  const keys = ['totalInf', 'ascBundle', 'ob66Claim', 'rage']
  // Only use fragment evidence once each remaining branch fits the other stats.
  const fields = ['chests', 'founder', 'dc14', 'archBundle', 'ob38Claim'].filter((k) => auto.has(k))
  let rows = survivors
  if (frag != null && (fields.length || survivors.length > 1)) {
    if (!survivors.length)
      survivors.push({
        ...p.ext,
        totalInf: totals[0],
        rage: +rage,
        result: {
          domains: Object.fromEntries(
            available(p).map((k) => [k, k in known ? [known[k]] : range(0, upCap(p, k))]),
          ),
        },
      })
    if (survivors.length > 8) return { question: split(survivors, keys, cap) }
    rows = []
    for (const s of survivors) {
      const ext = { ...p.ext, totalInf: s.totalInf, ascBundle: s.ascBundle, ob66Claim: s.ob66Claim }
      const matches = fragmentCandidates({ ...p, ext }, s.result.domains, frag, auto)
      if (!matches) return { question: { field: fields[0] || 'totalInf' } }
      for (const match of matches) rows.push({ ...s, ...match })
    }
    if (!rows.length) return { conflicts: ['frag'] }
    keys.push(...fields)
  }
  const inferredBonuses = {}
  if (rows.length) {
    const question = split(rows, keys, cap)
    if (question) return { question }
    if (fields.includes('chests') && rows[0].chests === cap && frag != null)
      return { question: { field: 'chests', min: cap, cap } }
    for (const key of keys)
      if (auto.has(key)) {
        const value = rows[0][key]
        if (key === 'rage') rage = !!value
        else p.ext[key] = value
        inferredBonuses[key] = value
      }
  }
  return resolveLevels(p, obs, rage, known, inferredBonuses)
}

function resolveLevels(p, obs, rage, known, inferredBonuses) {
  const r = infer(p, obs, { rage, known })
  if (r.conflicts.length) return r
  const active = available(p)
  const draft = { ...p, up: { ...p.up, ...r.fixed }, pending: r.pending }
  const order = rankQuestions(p, obs, r, rage)
  return {
    ...r,
    order,
    draft,
    rage,
    inferredBonuses,
    inferred: active.filter((k) => k in r.fixed && !(k in known)),
    confirmed: active.filter((k) => k in known),
  }
}
