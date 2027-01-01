// Pure view of the same submitted builds. No model fitting or moderation.
import { prepareLobo, prepareSimen } from './external.js'
import { prepare as old } from './engine-051.js'
import { prepare as shared } from './engine-061.js'
import { prepare as v062 } from './engine-062.js'
import { prepare as v072 } from './engine-072.js'
import { prepare as live } from './engine.js'
import { buildFor, simulateRate, differences, replayOverlaps } from './accuracy.js'
import { hasXP, measures } from './pilot-data.js'
import { windowKey } from './submission.js'
import { Rolls } from './random.js'
import { player } from './player.js'
import { player as previousPlayer } from './player-072.js'
import { blockIDs, ores } from './tables.js'
import { validate } from './profile.js'

export const engines = {
  lobo: [prepareLobo, false],
  simen: [prepareSimen, false],
  old: [old, false],
  shared: [shared, true],
  v062: [v062, true],
  v072: [v072, true],
  live: [live, true],
}
export const methods = Object.keys(engines)
export const types = measures.slice(0, -1)
export const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null)
export const error = (v, a) => (a > 0 && Number.isFinite(v) ? 100 * (v / a - 1) : null)


// The five level-97 setups are part of the 15-window study. The six-burn
// comparison reuses these setups and counts a second Flurry run separately.
// All three tables contain aggregate scores only.
const exactKeys = (obj, keys) =>
  obj != null && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k))

export function benchmarkSets(data, version) {
  if (!exactKeys(data, ['combined', 'level97', 'sixBurns'])) throw Error('Unknown benchmark format')
  const combined = researchScores(data.combined, version)
  const level97 = researchScores(data.level97, version)
  const sixBurns = researchScores(data.sixBurns, version, ['v072', 'live'])
  if (combined.windows !== 15 || combined.groups !== 11 ||
      level97.windows !== 5 || level97.groups !== 5 ||
      sixBurns.windows !== 6 || sixBurns.groups !== 5)
    throw Error('Unexpected benchmark coverage')
  return { combined, level97, sixBurns }
}

export function researchScores(data, version, models = methods) {
  if (
    !exactKeys(data, ['version', 'windows', 'groups', 'rows']) ||
    data.version !== version ||
    !Number.isSafeInteger(data.windows) ||
    !Number.isSafeInteger(data.groups) ||
    data.groups < 1 || data.windows < data.groups ||
    !Array.isArray(data.rows) || data.rows.length !== models.length
  ) throw Error('Unexpected benchmark version or size')
  const rows = models.map(model => {
    const row = data.rows.find(r => r?.model === model)
    if (!exactKeys(row, ['model', 'xp', 'total', 'divine']) ||
        !['xp', 'total', 'divine'].every(k => Number.isFinite(row[k]) && row[k] >= 0))
      throw Error('Incomplete benchmark')
    return { model, xp:row.xp, total:row.total, divine:row.divine }
  })
  return { windows:data.windows, groups:data.groups, rows }
}

// In the original five-engine private archive, "live" meant v0.6.2.
// Never fill the missing current engine with an older prediction.
export function archivedScores(rows) {
  const ids = ['lobo', 'simen', 'old', 'shared', 'v062']
  const cells = key => rows.flatMap(row => {
    const f = row?.fields?.[key]
    if (!f || !Number.isFinite(f.actual) || f.actual <= 0) return []
    const sim = {...f.sim, v062:f.sim?.live}
    if (!ids.every(m => Number.isFinite(sim[m]))) return []
    return [{ actual:f.actual, sim }]
  })
  const xp = cells('xp'), total = cells('total')
  return ids.map(model => ({model,xp:score(xp,model).mape,total:score(total,model).mape}))
}

// Independent rolled paths. A random phase avoids requiring every observed window
// to start at S1. Crop using actual block times, including simultaneous AoE kills.
export function paths(p, engine, seconds, trials, seed) {
  if (
    !(seconds > 0 && seconds <= 250000) ||
    !Number.isSafeInteger(trials) ||
    trials < 1 ||
    trials > 512
  )
    return null
  const values = Object.fromEntries([...measures, 'total'].map((k) => [k, []]))
  for (let i = 0; i < trials; i++) {
    const state = { ...p },
      run = engine(state, state.stats, false)
    let elapsed = 0,
      j = 0
    const base = seed + i * 100000
    const first = run(base)
    state.speed = first.speed
    const start = new Rolls(base + 1).next() * first.seconds
    const end = start + seconds
    const sums = new Float64Array(7)
    const collect = (t, id, xp, fragments) => {
      if (elapsed + t > start && elapsed + t <= end) {
        sums[0] += xp
        if (id % 7) sums[id % 7] += fragments
      }
    }
    while (elapsed < end) {
      if (++j > 99997) throw Error('Window too long')
      const d = run(base + j + 1, undefined, collect)
      if (!Number.isFinite(d.seconds) || d.seconds <= 0) throw Error('Invalid time')
      elapsed += d.seconds
      state.speed = d.speed
    }
    const round = (x) => Math.round(x * 100) / 100
    values.xp.push(round(sums[0]))
    values.total.push(round(sums.slice(1).reduce((a, b) => a + b, 0)))
    types.forEach((k, j) => values[k].push(round(sums[j + 1])))
  }
  return values
}

// Field reports record which abilities are unlocked, without tracking toggle
// history. A partial mask belongs in the separately generated research study.
function checkAuto(p, ...inputs) {
  const unlocked = (1 << (p.up[8] || 0)) - 1
  for (const obj of [p, ...inputs]) {
    const mask = obj?.abilityMask
    if (mask !== undefined &&
      (!Number.isInteger(mask) || mask < 0 || mask > 7 || (mask & unlocked) !== unlocked))
      throw Error('Replay requires all unlocked abilities on Auto')
  }
}

export function eligible(records) {
  const overlaps = replayOverlaps(records)
  const seen = new Set(),
    builds = new Map(),
    skips = [],
    cases = []
  for (const { status, seq, submission } of records) {
    if (status !== 'accepted') continue
    const { profile, windows } = submission
    for (const [index, w] of windows.entries()) {
      const id = String(seq) + (windows.length > 1 ? '.' + (index + 1) : '')
      try {
        if (overlaps.has(w)) throw Error('Overlapping capture')
        const p = buildFor({ submission: { profile, windows: [w] } })
        checkAuto(p, profile, profile.base, w)
        const seconds = w.rows.bank.delta
        if (!(seconds > 0 && Number.isFinite(seconds))) throw Error('Missing bank spend')
        const key = w.rows.bank.before != null ? windowKey(w) : 'practice-' + id
        if (seen.has(key)) throw Error('Duplicate readings')
        seen.add(key)
        const build = JSON.stringify({ ...p, speed: 0 })
        if (!builds.has(build)) builds.set(build, builds.size + 1)
        cases.push({ p, w, id, build: builds.get(build), seconds })
      } catch (e) {
        skips.push({ id, reason: e.message })
      }
    }
  }
  return { cases, skips }
}

// Accumulate only simulated breaks. No observed per-block history is inferred.
function captureXP() {
  const xp = blockIDs.map(() => 0)
  return {
    seconds: 0,
    counts: blockIDs.map(() => 0),
    xp,
    collect: (_time, id, reward) => {
      xp[id] += reward
    },
  }
}

export function xpBridge(p, { live, shared, lobo }) {
  // The frozen kernel uses the same combat as Lobo with mean XP and no Gleaming.
  // Apply the adapter's rank conversion only to the Gleaming coefficient.
  const a = previousPlayer({ ...p, up: { ...p.up, 46: (p.up[46] || 0) / 3 } })
  const bonus = Math.min(1, Math.max(0, a.gleam)) * (a.gleamMult - 1)
  const per = (trace, k, field = 'xp') => (trace[field][k] * 1000) / trace.seconds
  const blocks = blockIDs.map((key, k) => {
    const current = per(live, k),
      reference = per(shared, k),
      upstream = per(lobo, k)
    return {
      key,
      label: ores[k % 7] + ' T' + (1 + Math.floor(k / 7)),
      liveCount: per(live, k, 'counts'),
      loboCount: per(lobo, k, 'counts'),
      current,
      upstream,
      combat: reference - current,
      gleam: reference * bonus,
      rolls: upstream - reference * (1 + bonus),
      net: upstream - current,
    }
  })
  return { blocks, bonus, multiplier: a.gleamMult, chance: a.gleam }
}

export function compare({ p, w, id, build, seconds }, config, progress = () => {}) {
  checkAuto(p, w, config)
  const { digs, trials, seed } = config
  if (!Number.isSafeInteger(digs) || digs < 1 || digs > 8192) throw Error('Invalid dig count')
  const row = {
    id,
    level: p.level,
    rank: p.up[46] || 0,
    build,
    seconds,
    rounded: w.rows.bank.abbreviated,
    fields: {},
    draws: {},
  }
  const traces = { live: captureXP(), shared: captureXP(), lobo: captureXP() }
  for (const [model, [engine, average]] of Object.entries(engines)) {
    progress(model)
    const rates = simulateRate(p, digs, average, undefined, engine, traces[model])
    const gains = differences(w, rates)
    const kinds = types.slice(0, p.asc ? 6 : 5)
    const families = kinds.map((k) => gains.find((g) => g.key === k))
    if (families.every(Boolean)) {
      const sum = (k) => families.reduce((v, g) => v + g[k], 0)
      gains.push({
        key: 'total',
        actual: sum('actual'),
        predicted: sum('predicted'),
        approximate: families.some((g) => g.approximate),
      })
    }
    for (const g of gains) {
      const field = (row.fields[g.key] ??= { actual: g.actual, approx: !!g.approximate, sim: {} })
      field.sim[model] = g.predicted
    }
    row.draws[model] = paths(p, engine, seconds, trials, seed)
  }
  if (row.fields.xp) row.xpBridge = xpBridge(p, traces)
  return row
}

// Equal weight per positive window × fragment family. Require every model
// to predict the same cell, never include an aggregate alongside its parts.
export function matched(rows, keys, exact = false) {
  return rows.flatMap((r) =>
    keys.flatMap((key) => {
      const f = r.fields[key]
      if (
        !f ||
        !(f.actual > 0) ||
        (exact && (r.rounded || f.approx)) ||
        !methods.every((m) => Number.isFinite(f.sim[m]))
      )
        return []
      return [{ ...f, key, id: r.id, seconds: r.seconds, approx: r.rounded || f.approx }]
    }),
  )
}
export function score(cells, model) {
  const errors = cells.map((c) => error(c.sim[model], c.actual))
  const bias = mean(errors)
  return {
    mape: mean(errors.map(Math.abs)),
    bias,
    sd:
      errors.length > 1
        ? Math.sqrt(errors.reduce((s, e) => s + (e - bias) ** 2, 0) / (errors.length - 1))
        : null,
  }
}
export function inspect(entry) {
  return entry.submission.windows.map((w) => {
    const { profile } = entry.submission,
      b = profile.base
    const flags = []
    let valid = true
    try {
      buildFor({ submission: { profile, windows: [w] } })
    } catch (e) {
      valid = false
      if (e.message === 'Stamina differs from backup') {
        const p = validate({
          level: b.level,
          record: b.record,
          asc: b.asc,
          stats: b.stats,
          up: b.upgrades,
          speed: b.speedPool,
          cards: b.cards,
          ext: b.bonuses,
        })
        const observed = [
          w.digsite.before.maxStamina,
          w.digsite.after.maxStamina,
          profile.confirmed?.stamina,
        ].filter((v) => v != null)
        flags.push(
          'Max stamina ' +
            [...new Set(observed.map(Number))].join(' / ') +
            ' recorded, ' +
            player(p).stamina +
            ' in the saved build. Check the allocation, upgrades and cards.',
        )
      } else flags.push(e.message)
    }
    const missed = types.slice(0, profile.asc ? 6 : 5).filter((k) => w.rows[k]?.delta == null)
    return {
      valid,
      flags,
      missed,
      level: profile.level,
      seconds: w.rows.bank?.delta,
      xp: hasXP(w) ? w.rows.xp?.delta : null,
      rounded: w.rows.xp?.rateApproximate,
    }
  })
}

// Compare the same set of complete windows. Totals weight long samples by
// their actual gains. The XP / fragment ratio cancels the common clock.
export function combinedGains(rows, exact = false) {
  const paired = rows.filter((row) => matched([row], ['xp', 'total'], exact).length === 2)
  if (!paired.length) return null
  const sum = (fn) => paired.reduce((total, row) => total + fn(row), 0)
  const totals = (model) => {
    const value = (field) => model ? field.sim[model] : field.actual
    const xp = sum((r) => value(r.fields.xp))
    const fragments = sum((r) => value(r.fields.total))
    return { xp, fragments, ratio: fragments > 0 ? xp / fragments : null }
  }
  return {
    count: paired.length,
    seconds: sum((row) => row.seconds),
    approx: paired.some((r) => r.rounded || r.fields.xp.approx || r.fields.total.approx),
    actual: totals(),
    predictions: Object.fromEntries(methods.map((model) => [model, totals(model)])),
  }
}
