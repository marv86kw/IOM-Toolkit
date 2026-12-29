import { parseSave } from './profile.js'
import { families, slots } from './pilot-read.js'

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
export function compare(pair) {
  const rows = {},
    errors = {},
    warnings = []
  let count = 0
  try {
    const { before: a, after: b } = digContext(pair)
    if (
      pair.sameLevel &&
      ((a.level && b.level && +a.level !== +b.level) || (a.xpCap && b.xpCap && a.xpCap !== b.xpCap))
    )
      errors.xp = 'Level changed. Exclude XP or check the Digsite details.'
    if (a.maxStamina && b.maxStamina && a.maxStamina !== b.maxStamina)
      errors.context = 'Maximum stamina changed. Check the Digsite details.'
  } catch (e) {
    errors.context = e.message
  }
  for (const key of ['bank', ...measures]) {
    if (key === 'xp' && !pair.sameLevel) continue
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
    const diff = key === 'bank' ? a.value - b.value : b.value - a.value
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
    }
    if (key !== 'bank' && !hidden) count++
  }
  const bank = rows.bank
  if (bank)
    for (const k of measures) {
      if (!rows[k]) continue
      const r = rows[k]
      r.per1000 = r.delta === null ? null : +((1000 * r.delta) / bank.delta).toFixed(6)
      r.rateApproximate = r.abbreviated || bank.abbreviated
    }
  if (bank?.abbreviated) warnings.push('Banked seconds are abbreviated. Rates are estimates.')
  if (bank && bank.delta < 1000)
    warnings.push('Short sample. Try a longer capture for a steadier average.')
  return { rows, errors, warnings, ready: count > 0 && !Object.keys(errors).length }
}

export function pool(samples, includeEstimates = false) {
  const output = {}
  for (const key of measures) {
    let gained = 0,
      bank = 0,
      n = 0,
      estimated = false
    for (const s of samples) {
      const r = s.rows[key]
      if (!r || r.delta === null || (!includeEstimates && r.rateApproximate)) continue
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
