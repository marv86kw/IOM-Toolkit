// A Digsite screenshot records net banked seconds, not hit counts or whole digs.
import {
  compare,
  imported,
  labels,
  measures,
  sameLevel,
  sample,
  stages,
  version,
} from './pilot-data.js'
import { buildFor } from './accuracy.js'
import { contribution } from './submission.js'
import { player } from './player.js'

// Keep the exact optimizer estimates, even when the player chose "per tick".
export function forecast(row) {
  const seconds = row.minutes * 60
  if (!(seconds > 0 && Number.isFinite(seconds))) throw Error('Missing simulation time.')
  const rates = Object.fromEntries(
    measures.map((k, i) => [k, (1000 * (k === 'xp' ? row.xpPerRun : row.loot[i + 1])) / seconds]),
  )
  return { stats: [...row.stats], rates, n: row.n }
}

export function measured(profile, readings, scans) {
  if (profile.source === 'Example' || profile.exampleBuild)
    throw Error('Set up My Game to compare your own build.')
  if (profile.pending?.length) throw Error('Confirm the remaining upgrades in My Game.')
  const base = imported(JSON.stringify({ format: 'iom-tools/1', profile }))
  const setup = { base, level: base.level, asc: base.asc, allocation: base.stats }
  if (version.test(profile.source)) setup.version = profile.source
  const pair = structuredClone(readings)
  const warnings = []
  const stamina = player(profile).stamina
  for (const side of stages) {
    const r = pair[side]
    if (r.level && +r.level !== base.level)
      throw Error(
        'Arch level must stay at ' + base.level + ' in both shots. Check the readings or My Game.',
      )
    if (r.maxStamina && +r.maxStamina !== stamina)
      throw Error('This build has ' + stamina + ' max stamina. Check the build and readings.')
  }
  if (pair.before.xpCap && pair.after.xpCap && pair.before.xpCap !== pair.after.xpCap)
    throw Error('XP targets differ. Check both shots are from the same level.')
  pair.sameLevel = sameLevel(pair)
  if (!pair.sameLevel) warnings.push('XP needs both level and XP readings.')
  const incomplete = []
  for (const k of measures) {
    if (k !== 'xp' && !!pair.before[k] !== !!pair.after[k]) {
      delete pair.before[k]
      delete pair.after[k]
      incomplete.push(labels[k])
    }
  }
  if (incomplete.length) warnings.push('Missing a reading for ' + incomplete.join(', ') + '.')
  const { ready, errors, warnings: notes } = compare(pair)
  for (const [k, message] of Object.entries(errors))
    throw Error((labels[k] ? labels[k] + ' · ' : '') + message)
  if (!ready) throw Error('Check both bank readings and at least one measurable reward.')
  const entry = sample(pair, scans, { mode: 'rabbit', taps: 'none', seconds: null })
  const bank = entry.rows.bank.delta
  // Apply exactly the same replay eligibility checks as Model Lab. Short windows
  // still get a private comparison but cannot be sent to the review queue.
  const submission = { profile: setup, windows: [entry] }
  const replay = buildFor({ submission })
  if (bank > 1e10) throw Error('Check the number of banked seconds spent.')
  const payload = bank >= 1000 ? contribution(setup, [entry]) : null
  return { entry, replay, payload, warnings: [...warnings, ...notes] }
}

export function differences(entry, rates) {
  const rows = []
  for (const key of ['xp', ...measures.slice(0, -1)]) {
    const r = entry.rows[key]
    if (r?.delta == null) continue
    const predicted = (rates[key] * entry.rows.bank.delta) / 1000
    if (!Number.isFinite(predicted) || predicted < 0)
      throw Error('Invalid forecast. Run the search again.')
    const actual = r.delta
    rows.push({
      key,
      predicted,
      actual,
      approximate: r.rateApproximate,
      // Same sign and denominator as Model Lab bias. Zero has no relative error.
      error: actual > 0 ? (100 * (predicted - actual)) / actual : null,
    })
  }
  return rows
}
