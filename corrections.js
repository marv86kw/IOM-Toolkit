import { upgrades, blockIDs, requiredStage } from './tables.js'
import { upCap } from './player.js'

// A strict numeric allowlist. No profile, raw JSON, identifiers or files.
// A chosen value within an ambiguity is a label, not evidence of an error.
const statLimits = {
  record: 999,
  level: 999,
  stamina: 1e6,
  damage: 1e9,
  armorPen: 1e7,
  crit: 1000,
  critMult: 1e4,
  superCrit: 1000,
  superMult: 1e4,
  ultra: 1000,
  ultraMult: 1e4,
  instant: 1000,
  auto: 1000,
  gold: 1000,
  goldMult: 1e4,
  xp: 1e5,
  frag: 1e5,
  xpChance: 1000,
  xpMod: 1e5,
  lootChance: 1000,
  lootMod: 1e5,
  speedChance: 1000,
  speedGain: 1e5,
  refundChance: 1000,
  refundGain: 1e5,
  gleam: 1000,
  gleamMult: 1e4,
}
export function cleanCorrections(data) {
  const { id, level, record, asc, items } = data
  const numberIn = (v, max) => Number.isInteger(v) && v >= 0 && v <= max
  const reject = () => {
    throw Error('Invalid correction.')
  }
  if (
    data.consent !== true ||
    data.format !== 'iom-corrections/1' ||
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
    !numberIn(level, 999) ||
    !level ||
    (record !== undefined && (!numberIn(record, 999) || !record)) ||
    !numberIn(asc, 2) ||
    !Array.isArray(items) ||
    !items.length ||
    items.length > 106
  )
    reject()
  const seen = new Set()
  const cleaned = items.map(({ kind, key, before, after, choices, evidence }) => {
    if (
      !['stat', 'card', 'upgrade', 'choice', 'inference'].includes(kind) ||
      typeof key !== 'string' ||
      key.length > 16
    )
      reject()
    const row = kind + ':' + key
    if (seen.has(row)) reject()
    seen.add(row)
    let max
    if (kind === 'stat') {
      if (!Object.hasOwn(statLimits, key)) reject()
      max = statLimits[key]
    } else if (kind === 'card') {
      if (!blockIDs.includes(key)) reject()
      max = 4
    } else {
      if (
        !/^\d{1,2}$/.test(key) ||
        !Object.hasOwn(upgrades, key) ||
        (record !== undefined && record < (requiredStage[key] || 0))
      )
        reject()
      max = upCap({ asc, level }, key)
      if (!max) reject()
    }
    const valid = (v) =>
      numberIn(v, max) ||
      (kind === 'stat' && Number.isFinite(v) && v >= 0 && v <= max && Number(v.toFixed(2)) === v)
    if (!valid(after)) reject()
    const context = {}
    if (evidence !== undefined) {
      if (
        !['choice', 'inference'].includes(kind) ||
        !evidence ||
        typeof evidence !== 'object' ||
        Array.isArray(evidence)
      )
        reject()
      const fields = Object.entries(evidence)
      if (
        !fields.length ||
        fields.length > 8 ||
        fields.some(
          ([k, v]) =>
            !Object.hasOwn(statLimits, k) ||
            !Number.isFinite(v) ||
            v < 0 ||
            v > statLimits[k] ||
            Number(v.toFixed(2)) !== v,
        )
      )
        reject()
      context.evidence = Object.fromEntries(fields)
    }
    if (kind === 'choice') {
      if (
        !Array.isArray(choices) ||
        choices.length < 2 ||
        choices.length > max + 1 ||
        !choices.includes(after) ||
        choices.some((v, i) => !numberIn(v, max) || (i && v <= choices[i - 1]))
      )
        reject()
      return { kind, key, choices, after, ...context }
    }
    if (!valid(before) || before === after) reject()
    return { kind, key, before, after, ...context }
  })
  return { id, level, asc, items: cleaned }
}
