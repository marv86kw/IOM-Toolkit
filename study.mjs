// Offline only. No network, uploads, or edits to a player profile.
// node study.mjs [IOM-...json|demo] [digs] [firstSeed]
// node study.mjs [IOM-...json|demo] --paired [abilityMask[,abilityMask...]]
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildFor } from './accuracy.js'
import { prepare, forRolls, blockBase } from './engine.js'
import { prepare as previous, creditedBlock as previousCredit } from './engine-072.js'
import { player } from './player.js'
import { demo } from './profile.js'
import { contribution, windowKey } from './submission.js'
import { blockIDs } from './tables.js'
import { toolkitVersion } from './community-rules.js'
import { measures, hasXP } from './pilot-data.js'

const keys = ['xp', 'fragments', ...measures.slice(0, -1)]
const sum = (a) => a.reduce((s, v) => s + v, 0)
const plus = (a, b) => a.map((x, i) => x + b[i])
const zeros = () => keys.map(() => 0)
const rewards = (dig) => [dig.xp, sum(dig.frags), ...dig.frags.slice(1)]
const error = (sim, obs) => (obs > 0 ? 100 * (sim / obs - 1) : null)
const clamp = (n) => Math.min(1, Math.max(0, n))
const inc = (p, m) => clamp(p) * (m - 1)
const quantile = (a, q) => a[Math.ceil(q * a.length) - 1]

// Expected yields on the exact same block mix. All changes are diagnostic
// counterfactuals. They cannot affect seeds, block selection, or live play.
function variants(p) {
  const precise = player(p, p.stats, { preciseGains: true, preciseCombat: true })
  const a = forRolls(precise)
  const g = inc(a.gleam, a.gleamMult),
    x = inc(a.xpChance, a.xpMod)
  const f = inc(a.lootChance, a.lootMod)
  const rank = Math.min(p.up[46] || 0, 30)
  const oldG = inc(a.gleam, (a.gleamMult * (3 + 0.03 * rank)) / (3 * (1 + 0.03 * rank)))
  const twoLess = inc(a.xpChance - 0.02, a.xpMod)
  const reward = (profile, fn, xpFactor, fragFactor) =>
    blockIDs.map((id) => {
      const b = fn(p, profile, id)
      return [b.xp * xpFactor, b.frag * fragFactor]
    })
  const current = (xp = x, frag = f, gleam = g) =>
    reward(a, blockBase, 1 + xp, (1 + frag) * (1 + gleam))
  return {
    current: current(),
    noGleam: current(x, f, 0),
    priorStacking: reward(a, blockBase, (1 + x) * (1 + g), (1 + f) * (1 + g)),
    legacyGleam: current(x, f, oldG),
    noXPMod: current(0),
    noLootMod: current(x, 0),
    xpUnrounded: current(inc(precise.xpChance, a.xpMod)),
    xpTenths: current(inc(Math.floor(precise.xpChance * 1000 + 1e-10) / 1000, a.xpMod)),
    roundedRewards: reward(player(p), previousCredit, 1 + x, (1 + f) * (1 + g)),
    xpChanceMinus2pp: current(twoLess),
    xpModMinusOne: current(inc(a.xpChance, Math.max(1, a.xpMod - 1))),
    additiveXP: reward(a, blockBase, 1 + g + x, (1 + f) * (1 + g)),
    noXPModOnGleam: reward(a, blockBase, 1 + g + (1 - clamp(a.gleam)) * x, (1 + f) * (1 + g)),
    fullPrecision: current(),
  }
}

function summary(blocks, name, width) {
  const total = blocks.reduce((s, b) => s + b[name], 0)
  const seconds = sum(blocks.map((b) => b.seconds))
  const rate = total / seconds
  // Student t interval on the ratio of totals using 16 batch residuals.
  const ss = sum(blocks.map((b) => (b[name] - rate * b.seconds) ** 2))
  const margin = (2.13145 * Math.sqrt((ss * 16) / 15)) / seconds
  return { mean: rate * width, ci95: [Math.max(0, rate - margin) * width, (rate + margin) * width] }
}

export function study(profile, width, n = 4096, seed = 900000, actual = {}) {
  if (
    !Number.isInteger(n) ||
    n < 32 ||
    n % 16 ||
    n > 100000 ||
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed + n > 2 ** 32 ||
    !Number.isFinite(width) ||
    width < 1000
  )
    throw Error('Use 32–100000 digs in 16 equal batches and a window of at least 1,000 seconds.')
  const p = structuredClone(profile)
  const raw = prepare(p),
    averaged = prepare(p, p.stats, true)
  const blocks = Array.from({ length: 16 }, () => ({
    seconds: 0,
    rawXP: 0,
    rawLoot: 0,
    meanXP: 0,
    meanLoot: 0,
  }))
  const mix = blockIDs.map(() => 0),
    windows = []
  let time = 0,
    ticks = 0,
    bucket = zeros(),
    complete = 0,
    alwaysFast = true
  let ordinary = zeros(),
    expected = zeros()
  function cutoff(t) {
    while (t >= (complete + 1) * width) {
      windows.push(bucket)
      bucket = zeros()
      complete++
    }
  }
  function collect(seconds, id, xp, frag) {
    cutoff(time + seconds)
    bucket[0] += xp
    if (id % 7) {
      bucket[1] += frag
      bucket[1 + (id % 7)] += frag
    }
  }
  for (let i = 0; i < n; i++) {
    const u = raw(seed + i, undefined, collect),
      v = averaged(seed + i)
    if (
      u.ticks !== v.ticks ||
      u.floor !== v.floor ||
      u.seconds !== v.seconds ||
      u.speed !== v.speed ||
      u.counts.some((c, k) => c !== v.counts[k])
    )
      throw Error('Combat paths diverged at seed ' + (seed + i))
    if (p.speed < u.ticks) alwaysFast = false
    time += u.seconds
    cutoff(time)
    ticks += u.ticks
    p.speed = u.speed
    const b = blocks[Math.floor((16 * i) / n)]
    b.seconds += u.seconds
    b.rawXP += u.xp
    b.rawLoot += sum(u.frags)
    b.meanXP += v.xp
    b.meanLoot += sum(v.frags)
    ordinary = plus(ordinary, rewards(u))
    expected = plus(expected, rewards(v))
    u.counts.forEach((c, k) => (mix[k] += c))
  }
  // Never divide marginal quantiles. The numerator and denominator
  // must come from the SAME interval to preserve the joint block mix.
  const ratios = windows
    .filter((w) => w[1] > 0)
    .map((w) => w[0] / w[1])
    .sort((a, b) => a - b)
  const xpPerFragment = {
    actual: actual.fragments > 0 && actual.xp != null ? actual.xp / actual.fragments : null,
    expected: expected[1] > 0 ? expected[0] / expected[1] : null,
    complete: ratios.length,
    range95: ratios.length >= 100 ? [quantile(ratios, 0.025), quantile(ratios, 0.975)] : null,
  }
  const byReward = Object.fromEntries(
    keys.map((k, i) => {
      const sim = (expected[i] * width) / time
      const obs = actual[k] ?? null
      const sorted = windows.map((w) => w[i]).sort((a, b) => a - b)
      return [
        k,
        {
          actual: obs,
          raw: (ordinary[i] * width) / time,
          expected: sim,
          biasPct: error(sim, obs),
          range95: complete >= 100 ? [quantile(sorted, 0.025), quantile(sorted, 0.975)] : null,
        },
      ]
    }),
  )
  const rules = variants(profile)
  const scenarios = Object.fromEntries(
    Object.entries(rules).map(([name, values]) => {
      const [xp, fragments] = [0, 1].map(
        (k) => (sum(mix.map((c, i) => c * values[i][k])) * width) / time,
      )
      return [
        name,
        {
          xp,
          fragments,
          xpPct: error(xp, actual.xp),
          fragmentPct: error(fragments, actual.fragments),
          ratioPct:
            fragments > 0 && actual.fragments > 0
              ? error(xp / fragments, actual.xp / actual.fragments)
              : null,
        },
      ]
    }),
  )
  if (
    Math.abs(scenarios.current.xp - byReward.xp.expected) >
      1e-8 * Math.max(1, byReward.xp.expected) ||
    Math.abs(scenarios.current.fragments - byReward.fragments.expected) >
      1e-8 * Math.max(1, byReward.fragments.expected)
  )
    throw Error('Block reconstruction diverged')
  return {
    toolkitVersion,
    width,
    n,
    seed,
    complete,
    xpPerFragment,
    seconds: time,
    ticks,
    speedDelta: ((p.speed - profile.speed) * width) / time,
    alwaysFast,
    byReward,
    scenarios,
    meanUncertainty: alwaysFast
      ? Object.fromEntries(
          ['rawXP', 'meanXP', 'rawLoot', 'meanLoot'].map((k) => [k, summary(blocks, k, width)]),
        )
      : null,
    xpShare: Object.fromEntries(
      mix.map((count, i) => [blockIDs[i], (count * rules.current[i][0]) / expected[0]]),
    ),
  }
}

// Compare whole engines. A batch starts fresh and then carries the speed pool
// and each engine's own timers. Match seeds, never force the paths to match.
const starts = [170000, 850000, 2700000, 4120000, 5800000, 7260000]
const targets = ['div', 'fragments', 'xp']
function replay(engine, profile, abilityMask, size) {
  let seconds = 0, div = 0, fragments = 0, xp = 0
  for (const first of starts) {
    const state = { ...profile }
    const run = engine(state, state.stats, true, { abilityMask })
    for (let i = 0; i < size; i++) {
      const d = run(first + i)
      state.speed = d.speed
      seconds += d.seconds
      xp += d.xp
      div += d.frags[6]
      fragments += sum(d.frags)
    }
  }
  return { seconds, div, fragments, xp }
}

export function pairedStudy(rows, size = 2048) {
  if (!Number.isInteger(size) || size < 1 || size > 100000 || !rows.length ||
      rows.some(({ width, abilityMask }) => !Number.isFinite(width) || width < 1000 ||
        !Number.isInteger(abilityMask) || abilityMask < 0 || abilityMask > 7))
    throw Error('Check batch size, bank spend and ability masks (0–7).')
  const compare = (engine) => {
    const setups = new Map()
    const windows = rows.map(({ profile, width, actual, abilityMask }) => {
      const key = JSON.stringify([profile, abilityMask])
      if (!setups.has(key)) setups.set(key, replay(engine, profile, abilityMask, size))
      const totals = setups.get(key)
      const results = Object.fromEntries(targets.map((k) => {
        const expected = totals[k] * width / totals.seconds
        return [k, { expected, actual: actual[k] ?? null, biasPct: error(expected, actual[k]) }]
      }))
      return { width, abilityMask, ...results }
    })
    const scores = Object.fromEntries(targets.map((k) => {
      const valid = windows.map(w => w[k]).filter(r => r.biasPct != null)
      const n = valid.length
      return [k, {
        n,
        mape: n ? sum(valid.map(r => Math.abs(r.biasPct))) / n : null,
        pooledBiasPct: error(sum(valid.map(r => r.expected)), sum(valid.map(r => r.actual))),
      }]
    }))
    return { setups: setups.size, scores, windows }
  }
  return { toolkitVersion, starts, digsPerSetup: starts.length * size,
    v072: compare(previous), live: compare(prepare) }
}

function readWindows(path) {
  if (path === 'demo') return [{ example: true, profile: demo(), width: 20000, actual: {} }]
  const report = JSON.parse(readFileSync(path, 'utf8'))
  if (report.format !== 'iom-tools/field-1') throw Error('Expected a Test data report.')
  const { profile, windows } = contribution(report.profile, report.windows)
  if (new Set(windows.map(windowKey)).size !== windows.length)
    throw Error('Repeated observation window.')
  return windows.map((w) => {
    const p = buildFor({ submission: { profile, windows: [w] } })
    const actual = Object.fromEntries(
      measures.map((k) => [
        k,
        k === 'xp' && !hasXP(w) ? null : (w.rows[k]?.delta ?? null),
      ]),
    )
    const types = measures.slice(0, p.asc ? 6 : 5)
    if (types.every((k) => actual[k] != null)) actual.fragments = sum(types.map((k) => actual[k]))
    return {
      reconstructed: report.reconstructed === true,
      gameVersion: profile.version || null,
      rounded: Object.values(w.rows).some((row) => row.abbreviated),
      profile: p, width: w.rows.bank.delta, actual,
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , path = 'demo', digs = '4096', arg] = process.argv
  const rows = readWindows(path)
  if (digs === '--paired') {
    const masks = (arg ?? '7').split(',')
    if ((masks.length !== 1 && masks.length !== rows.length) || !masks.every(v => /^[0-7]$/.test(v)))
      throw Error('Use one Auto mask (0–7) or one per window in report order.')
    const paired = pairedStudy(rows.map((row, i) => ({
      ...row, abilityMask: Number(masks[i] ?? masks[0]),
    })))
    const inputs = rows.map(({ profile, width, actual, ...metadata }) => metadata)
    console.log(JSON.stringify({ inputs, ...paired }, null, 2))
  } else {
    const out = rows.map(({ profile, width, actual, ...metadata }) => ({
      ...metadata, ...study(profile, width, +digs, +(arg ?? 900000), actual),
    }))
    console.log(JSON.stringify(path === 'demo' ? out[0] : out, null, 2))
  }
}
