// A Digsite screenshot records net banked seconds, not hit counts or whole digs.
import {
  compare,
  imported,
  labels,
  measures,
  sameLevel,
  isLevelUp,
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
  const up = isLevelUp(pair)
  if (pair.before.level && +pair.before.level !== base.level)
    throw Error('My Game must match the starting Arch level. Check the Before shot.')
  if (!up && pair.after.level && +pair.after.level !== base.level)
    throw Error('Check the Before and After Arch levels and shot order.')
  if (up && !pair.levelUp) throw Error('Did you change your build during the burn?')
  for (const side of stages) {
    if (side === 'after' && up && pair.levelUp === 'changed') continue
    const r = pair[side]
    if (r.maxStamina && +r.maxStamina !== stamina)
      throw Error('This build has ' + stamina + ' max stamina. Check the build and readings.')
  }
  if (!up && pair.before.xpCap && pair.after.xpCap && pair.before.xpCap !== pair.after.xpCap)
    throw Error('XP targets differ. Check both shots are from the same level.')
  pair.sameLevel = sameLevel(pair)
  if (!up && !pair.sameLevel) warnings.push('XP needs both level and XP readings.')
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
  const replay = entry.levelUp === 'changed' ? null : buildFor({ submission })
  if (bank > 1e10) throw Error('Check the number of banked seconds spent.')
  const payload = bank >= 1000 ? contribution(setup, [entry]) : null
  return { entry, replay, payload, warnings: [...warnings, ...notes] }
}

export { differences } from './accuracy.js'
