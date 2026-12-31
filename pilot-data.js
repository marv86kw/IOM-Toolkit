import { levelXP } from './costs.js'
import { parseSave } from './profile.js'
import { families, slots } from './pilot-read.js'
import { player } from './player.js'
import { keys } from './tables.js'

// A backup can have the right level but a different stat split from the dig.
// Missing readings are optional. Never reconstruct the split from stamina.
export function backupCheck(base, digsite = {}) {
  if (base?.kind !== 'backup') return null
  const { stamina } = player({
    ...base,
    up: base.upgrades,
    ext: base.bonuses,
    speed: base.speedPool,
  })
  const observed = stages.map((side) => number(digsite[side]?.maxStamina, true)?.value)
  return {
    stamina,
    split: keys.map((key, i) => key + ' ' + base.stats[i]).join(' · '),
    observed,
    mismatch: observed.some((n) => n != null && n !== stamina),
  }
}

const scales = { '': 1, k: 1000, m: 1e6, b: 1e9, t: 1e12 }
export const measures = [...families, 'xp']
export const stages = ['before', 'after']
export const labels = {
  bank: 'Bank (s)',
  com: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  leg: 'Legendary',
  myth: 'Mythic',
  div: 'Divine',
  xp: 'Arch XP',
}
export const version = /^v?\d{1,3}(\.\d{1,4}){1,3}$/i

// Store display strings, including trailing zeroes. "1.0k" and "1.00k"
// convey different precision. Never turn an absent balance into a zero.
export function number(s, integer = false) {
  const text = String(s ?? '')
    .trim()
    .toLowerCase()
  if (!text) return null
  const parts = /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,6}))?)([kmbt]?)$/.exec(text)
  if (!parts) throw Error('Use digits, 1,000 or 1.5k.')
  const factor = scales[parts[3]],
    value = Number(parts[1].replaceAll(',', '')) * factor
  if (
    !Number.isFinite(value) ||
    value > Number.MAX_SAFE_INTEGER ||
    (integer && !Number.isSafeInteger(value))
  )
    throw Error('Enter a valid whole number of banked seconds.')
  return { text, value, step: parts[3] ? factor / 10 ** (parts[2]?.length || 0) : 0 }
}

export const contextLabels = {
  level: 'Arch level',
  xpCap: 'XP needed',
  stage: 'Stage',
  stamina: 'Stamina',
  maxStamina: 'Max stamina',
  speedPool: 'Speed Mod Pool',
}
export function digContext(pair) {
  const result = {}
  for (const side of stages) {
    result[side] = {}
    for (const k of Object.keys(contextLabels)) {
      const raw = pair[side][k]
      if (!raw) continue
      const n = number(raw, true)
      if (
        !n ||
        (k !== 'speedPool' && k !== 'xpCap' && n.step) ||
        (k === 'level' && (n.value < 1 || n.value > 999))
      )
        throw Error('Check the level and Digsite counters.')
      result[side][k] = n.text
    }
    const c = result[side]
    if (c.stamina && c.maxStamina && +c.stamina > +c.maxStamina)
      throw Error('Check current and maximum stamina.')
  }
  return result
}

export function sameLevel(pair) {
  const a = pair.before,
    b = pair.after
  return (
    !!a.level &&
    a.level === b.level &&
    !!a.xp &&
    !!b.xp &&
    (!a.xpCap || !b.xpCap || a.xpCap === b.xpCap)
  )
}
export function isLevelUp(pair) {
  return !!pair.before?.level && +pair.after?.level > +pair.before.level
}

export function hasXP(w) {
  return w.levelUnchanged === true || w.rows.xp?.rollover === true
}

// A new XP bar starts at zero. Use the planner curve for completed bars.
// Both OCR targets, if present, must agree within their display precision.
function completedXP(pair, start, end) {
  let sum = 0
  for (const [shot, value] of [[pair.before, start], [pair.after, end]]) {
    const target = levelXP(+shot.level)
    const cap = number(shot.xpCap, true)
    if (target > Number.MAX_SAFE_INTEGER || value.value > target + value.step ||
        (cap && Math.abs(cap.value - target) > Math.max(1, cap.step))) return null
  }
  for (let level = +pair.before.level; level < +pair.after.level; level++) sum += levelXP(level)
  return sum <= Number.MAX_SAFE_INTEGER ? sum : null
}

export function compare(pair) {
  const rows = {},
    errors = {},
    warnings = []
  let count = 0
  const up = isLevelUp(pair)
  const rollover = up && ['unchanged', 'changed'].includes(pair.levelUp)
  if (pair.levelUp != null && (!rollover || pair.sameLevel))
    errors.context = 'Check the level change and build.'
  if (pair.before.level && pair.after.level && +pair.after.level < +pair.before.level)
    errors.context = 'Arch level fell. Check the order and level readings.'
  try {
    const { before: a, after: b } = digContext(pair)
    if (
      pair.sameLevel &&
      ((a.level && b.level && +a.level !== +b.level) || (a.xpCap && b.xpCap && a.xpCap !== b.xpCap))
    )
      errors.xp = 'Level changed. Exclude XP or check the Digsite details.'
    if (pair.levelUp !== 'changed' && a.maxStamina && b.maxStamina && a.maxStamina !== b.maxStamina)
      errors.context = 'Maximum stamina changed. Check the Digsite details.'
  } catch (e) {
    errors.context = e.message
  }
  for (const key of ['bank', ...measures]) {
    const crossing = key === 'xp' && rollover
    if (key === 'xp' && !pair.sameLevel && !crossing) continue
    if (crossing && (!pair.before.xp || !pair.after.xp || errors.context)) {
      warnings.push('XP excluded. Check both XP readings.')
      continue
    }
    let a, b
    try {
      a = number(pair.before[key], key === 'bank')
      b = number(pair.after[key], key === 'bank')
    } catch (e) {
      errors[key] = e.message
      continue
    }
    if (!a && !b && key !== 'bank') continue
    if (!a || !b) {
      errors[key] =
        key === 'bank' ? 'Enter both bank readings.' : 'Complete both fields or clear both.'
      continue
    }
    const completed = crossing ? completedXP(pair, a, b) : 0
    if (crossing && (completed == null || completed + b.value <= a.value)) {
      warnings.push('XP excluded. Check XP and XP needed for each level.')
      continue
    }
    if (crossing) warnings.push('XP estimated across levels ' + (+pair.before.level) + ' → ' + (+pair.after.level) + '.')
    const diff = key === 'bank' ? a.value - b.value : completed + b.value - a.value
    const approx = Boolean(a.step || b.step)
    if (diff < 0 || (key === 'bank' && !diff)) {
      errors[key] =
        key === 'bank'
          ? 'Bank must decrease. Check the order.'
          : 'Balance fell. Check for spending or a reset.'
      continue
    }
    // A conservative display-resolution check, not a statistical confidence interval.
    const hidden = approx && diff <= Math.max(a.step, b.step)
    if (key === 'bank' && hidden) {
      errors.bank = 'Bank change is too small for the displayed precision.'
      continue
    }
    if (hidden) warnings.push(labels[key] + ' change is below display precision.')
    rows[key] = {
      before: a.text,
      after: b.text,
      delta: hidden ? null : +diff.toFixed(6),
      abbreviated: approx,
      ...(crossing ? { rollover: true } : {}),
    }
    if (key !== 'bank' && !hidden) count++
  }
  const bank = rows.bank
  if (bank)
    for (const k of measures) {
      if (!rows[k]) continue
      const r = rows[k]
      r.per1000 = r.delta === null ? null : +((1000 * r.delta) / bank.delta).toFixed(6)
      r.rateApproximate = r.abbreviated || bank.abbreviated || !!r.rollover
    }
  if (bank?.abbreviated) warnings.push('Banked seconds are abbreviated. Rates are estimates.')
  if (bank && bank.delta < 1000)
    warnings.push('Short sample. Try a longer capture for a steadier average.')
  return { rows, errors, warnings, ready: count > 0 && !Object.keys(errors).length }
}

// Captures can describe the whole burn as well as successive checkpoints.
// A balance by itself is not an ID. Link only matching reward snapshots at an
// exact bank reading, within the same build and play conditions. Each linked
// group contributes the widest non-overlapping coverage, preferring the full
// reading on ties so rounded interior readings cannot inflate the sample size.
export function coveredWindows(samples) {
  const groups = new Map()
  const skipped = new Set()
  const owners = new Map()
  for (const w of samples) {
    const bank = w.rows?.bank
    if (!bank?.before || !bank.after || bank.abbreviated || !(bank.delta > 0)) continue
    const keys = measures.filter((k) => w.rows[k]?.before != null && w.rows[k]?.after != null)
    if (!keys.length) continue
    const endpoints = stages.map((side) => JSON.stringify([
      w.mode, w.manualTaps, number(bank[side]).value,
      ...keys.map((k) => [k, number(w.rows[k][side]).value]),
    ]))
    let group = owners.get(endpoints[0]) || owners.get(endpoints[1])
    if (!group) {
      group = new Set()
      groups.set(group, [])
    }
    for (const key of endpoints) {
      const prior = owners.get(key)
      if (prior && prior !== group) {
        groups.get(group).push(...groups.get(prior))
        groups.delete(prior)
        for (const k of prior) {
          group.add(k)
          owners.set(k, group)
        }
      }
      group.add(key)
      owners.set(key, group)
    }
    groups.get(group).push({ w, lo: number(bank.after).value, hi: number(bank.before).value })
  }
  for (const rows of groups.values()) {
    if (rows.length < 2) continue
    rows.sort((a, b) => a.hi - b.hi || a.lo - b.lo)
    const best = [{ seconds: 0, count: 0 }]
    for (const [i, row] of rows.entries()) {
      let j = i
      while (j && rows[j - 1].hi > row.lo) j--
      const previous = best[j]
      const seconds = previous.seconds + row.hi - row.lo
      const take = seconds > best[i].seconds ||
        (seconds === best[i].seconds && previous.count + 1 < best[i].count)
      best.push(take ? { seconds, count: previous.count + 1, previous, row } : best[i])
      skipped.add(row.w)
    }
    for (let s = best.at(-1); s.row; s = s.previous) skipped.delete(s.row.w)
  }
  return skipped
}

export function pool(samples, includeEstimates = false) {
  const output = {}
  for (const key of measures) {
    let gained = 0,
      bank = 0,
      n = 0,
      estimated = false
    const eligible = samples.filter((s) => {
      const r = s.rows[key]
      return s.levelUp !== 'changed' && r?.delta != null && (includeEstimates || !r.rateApproximate)
    })
    const overlaps = coveredWindows(eligible)
    for (const s of eligible) {
      if (overlaps.has(s)) continue
      const r = s.rows[key]
      if (r.rateApproximate) estimated = true
      gained += r.delta
      bank += s.rows.bank.delta
      n++
    }
    if (bank)
      output[key] = {
        samples: n,
        rateApproximate: estimated,
        netBankSeconds: bank,
        gain: +gained.toFixed(6),
        per1000: +((1000 * gained) / bank).toFixed(6),
      }
  }
  return output
}

export function imported(text) {
  if (text.length > 2e6) throw Error('Choose a smaller stats file.')
  const source = JSON.parse(text.replace(/^\uFEFF/, ''))
  const full = source?.format === 'iom-tools/1'
  if (!full && (!source?.stats || Array.isArray(source.stats)))
    throw Error('Select a game stats export or full IOM Tools backup.')
  if (!full && source.format) throw Error('Choose a game export without a custom format.')
  const p = parseSave(text)
  // parseSave validates numbers and known upgrade/card keys. No account names,
  // save timestamps, fragments, free text, raw saves or file metadata.
  if (full)
    return {
      kind: 'backup',
      level: p.level,
      record: p.record,
      asc: p.asc,
      stats: p.stats,
      speedPool: p.speed,
      upgrades: { ...p.up },
      unverified: p.pending,
      cards: Object.fromEntries(slots.map((k) => [k, p.cards[k] ?? 0])),
      bonuses: p.ext,
    }
  return {
    kind: 'game',
    version: version.test(p.source) ? p.source : null,
    bonuses: Object.fromEntries(p.from.map((k) => [k, p.ext[k]])),
  }
}

export function sample(pair, scan, meta) {
  const { rows, ready } = compare(pair)
  if (isLevelUp(pair) && !pair.levelUp) throw Error('Confirm whether the build changed.')
  if (!ready) throw Error('Check the bank and at least one complete reward row.')
  if (
    !['none', 'some', 'unknown'].includes(meta.taps) ||
    !['rabbit', 'slow', 'mixed'].includes(meta.mode)
  )
    throw Error('Check the test conditions.')
  const observed = {}
  for (const side of stages) {
    observed[side] = {}
    for (const key of ['bank', ...measures]) {
      if (!rows[key] || !scan[side]?.[key]) continue
      const value = number(scan[side][key])
      if (value) observed[side][key] = value.text
    }
  }
  return {
    rows,
    digsite: digContext(pair),
    reader: observed,
    mode: meta.mode,
    manualTaps: meta.taps,
    elapsedSeconds: meta.seconds,
    levelUnchanged: pair.sameLevel ? true : null,
    ...(pair.levelUp ? { levelUp: pair.levelUp } : {}),
  }
}
export function duplicate(samples, entry) {
  const r = entry.rows.bank
  return samples.some((s) =>
    ['before', 'after'].every((k) => number(r[k]).value === number(s.rows.bank[k]).value),
  )
}
export function packet(profile, samples) {
  // Keep distinct play conditions separate. A rate across mixed modes is hard to interpret.
  const groups = new Map()
  for (const s of samples) {
    if (s.levelUp === 'changed') continue
    const key = s.mode + '-' + s.manualTaps
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s)
  }
  return {
    format: 'iom-tools/field-1',
    unit: 'per-1000-net-banked-seconds',
    profile,
    windows: samples,
    pooledByCondition: Array.from(groups.values(), (group) => ({
      mode: group[0].mode,
      manualTaps: group[0].manualTaps,
      unabbreviated: pool(group),
      displayed: pool(group, true),
    })),
  }
}
