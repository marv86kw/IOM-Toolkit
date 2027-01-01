import { blockIDs, keys, upgrades } from './tables.js'
import { budget, caps, upCap, obeliskMinimum } from './player.js'

// [display name, maximum, minimum, simulator row]. A missing value is never
// inferred from a similar-sounding mining stat.
export const external = {
  obelisk: ['Obelisk level', 999, 0, 28],
  ob38Claim: ['OB38 · +5% fragments', 2, 0],
  ob66Claim: ['OB66 · +2 pp loot mod chance', 2, 0],
  founder: ['Founder tier', 13, 0, 29],
  diggyUnlocked: ['Diggy Diggy Hole unlocked', 1, 0],
  diggyLevel: ['Spell level', 50, 0],
  diggyPotency: ['Potency rank', 10, 0],
  axolotl: ['Axolotl quest rank', 11, -1, 5],
  dino: ['Dino quest rank', 11, -1, 6],
  geoduck: ['Geoduck tribute', 1, 0],
  chests: ['Mythic chests', 1e12, 0, 8],
  bonker: ['Block Bonker', 1, 0, 12],
  avada: ['Avada Keda', 1, 0, 9],
  archBundle: ['Archaeology bundle', 1, 0, 15],
  ascBundle: ['Ascension bundle', 1, 0, 16],
  ability: ['Arch Ability card', 4, 0, 20],
  abilityPct: ['Infernal cooldown reduction (%)', 70, 0],
  totalInf: ['Total Infernal Cards', 100000, 0],
  infernalMulti: ['External infernal multiplier', 100, 0],
  hestia: ['Hestia idol', 3000, 0, 4],
  hades: ['Hades idol', 6666, 0, 21],
  lynx: ['Lynx star', 50, 0, 22],
  kromak: ['Kromak gild bonus', 1, 0, 23],
  gilded: ['Gilded W4 statues', 9, 0, 24],
  quest22: ['World Quest 22', 1, 0, 25],
  dc14: ['Divine Challenge 14', 1, 0, 26],
  dc17: ['Divine Challenge 17', 1, 0, 27],
  arcanaInfernal: ['Arcana infernal level', Number.MAX_SAFE_INTEGER, 0],
  bh29: ['Black Hole 29', 1, 0],
}
export const components = ['hades', 'lynx', 'kromak', 'gilded', 'quest22', 'dc17', 'arcanaInfernal', 'bh29']
export const diggyKeys = ['diggyUnlocked', 'diggyLevel', 'diggyPotency']
const legacyDefaults = {
  arcanaInfernal: 0,
  bh29: 0,
  ob38Claim: 0,
  ob66Claim: 0,
  diggyUnlocked: 0,
  diggyLevel: 0,
  diggyPotency: 0,
}

export function blank() {
  return {
    level: 1,
    record: 1,
    asc: 0,
    speed: 0,
    stats: keys.map(() => 0),
    up: {},
    cards: {},
    ext: Object.fromEntries(Object.entries(external).map(([k, v]) => [k, v[2]])),
    source: 'Manual',
    from: [],
  }
}
export function demo() {
  const p = blank()
  Object.assign(p, {
    level: 73,
    record: 81,
    asc: 1,
    speed: 1540000,
    stats: [24, 28, 0, 0, 25, 1, 0],
    source: 'Example',
    up: {
      3: 3,
      4: 2,
      5: 2,
      8: 3,
      9: 25,
      10: 25,
      11: 25,
      12: 5,
      13: 25,
      14: 20,
      15: 20,
      16: 10,
      17: 15,
      18: 15,
      20: 25,
      21: 20,
      22: 10,
      23: 5,
      24: 20,
      25: 5,
      26: 5,
      28: 15,
      29: 10,
      30: 20,
      31: 10,
      32: 5,
      33: 5,
      35: 5,
      36: 19,
      37: 12,
      38: 5,
      39: 12,
      40: 2,
      41: 1,
      47: 1,
      48: 5,
      49: 5,
      50: 1,
    },
  })
  Object.assign(p.ext, {
    obelisk: 66,
    hestia: 30,
    axolotl: 10,
    dino: 9,
    chests: 44,
    geoduck: 1,
    bonker: 1,
    avada: 1,
    ability: 3,
    totalInf: 145,
  })
  for (const id of blockIDs.slice(0, 21))
    p.cards[id] = id.startsWith('div') ? Number(id === 'div1') * 2 : 3
  return p
}
function numeric(v, name, min, max, integer = true) {
  if (!Number.isFinite(v) || (integer && !Number.isInteger(v)) || v < min || v > max)
    throw Error(name + ' must be ' + min + '–' + max + (integer ? ' (whole numbers).' : '.'))
  return v
}
// Remember the original value so trying an ascension and switching back
// cannot permanently grant rewards to a lower-level account.
export function withObelisk(p) {
  const min = obeliskMinimum(p.asc)
  const level = p.ext.obelisk
  if (Number.isInteger(level) && level >= 0 && level < min)
    return { ...p, priorObelisk: level, ext: { ...p.ext, obelisk: min } }
  if (p.priorObelisk === undefined || (min && level === min)) return p
  const { priorObelisk, ...rest } = p
  if (!min && level === obeliskMinimum(1)) rest.ext = { ...p.ext, obelisk: priorObelisk }
  return rest
}

export function validate(p) {
  for (const obj of [p.up, p.cards, p.ext]) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj))
      throw Error('Incomplete game profile.')
  }
  if (
    p.pending !== undefined &&
    (!Array.isArray(p.pending) ||
      !p.pending.every((k) => Number.isInteger(k) && Object.hasOwn(upgrades, k)))
  )
    throw Error('Invalid review list.')
  if (
    p.fragments !== undefined &&
    (!Array.isArray(p.fragments) ||
      p.fragments.length !== 6 ||
      !Array.from(p.fragments).every(
        (n) => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER,
      ))
  )
    throw Error('Expected six fragment balances.')
  if (
    p.idols !== undefined &&
    (!Array.isArray(p.idols) ||
      p.idols.length > 37 ||
      Array.from(p.idols).some((n) => !Number.isSafeInteger(n) || n < 0 || n > 1000000))
  )
    throw Error('Check the idol counts in your export.')
  if (p.totalInfChecked !== undefined && typeof p.totalInfChecked !== 'boolean')
    throw Error('Invalid Infernal total confirmation.')
  if (p.infernalArch !== undefined && typeof p.infernalArch !== 'boolean')
    throw Error('Invalid Infernal Arch unlock.')
  if (p.priorObelisk !== undefined) numeric(p.priorObelisk, 'Previous Obelisk', 0, 65)
  // Preserve older builds without assuming an Arcanist unlock.
  if (Object.keys(legacyDefaults).some((k) => !Object.hasOwn(p.ext, k)))
    p = { ...p, ext: { ...legacyDefaults, ...p.ext } }
  numeric(p.asc, 'Ascension', 0, 2)
  numeric(p.level, 'Archaeology level', 1, 999)
  numeric(p.speed, 'Speed Mod Pool', 0, Number.MAX_SAFE_INTEGER)
  numeric(p.record, 'Highest stage', 1, 999)
  for (const [k, [label, max, min]] of Object.entries(external))
    numeric(p.ext[k], label, min, max, !['infernalMulti', 'abilityPct'].includes(k))
  if (p.ext.infernalMulti && p.ext.infernalMulti < 1)
    throw Error('Use 0 for calculated infernal bonus or a multiplier of at least 1.')
  for (const [k, v] of Object.entries(p.up)) {
    if (!Object.hasOwn(upgrades, k)) throw Error('Unknown upgrade ' + k)
    numeric(v, upgrades[k][0], 0, upCap(p, k))
  }
  if (!Array.isArray(p.stats) || p.stats.length !== 7) throw Error('Expected seven stat values.')
  const max = caps(p)
  p.stats.forEach((v, i) => numeric(v, keys[i], 0, max[i]))
  if (p.stats.reduce((s, v) => s + v, 0) > budget(p))
    throw Error('Stat allocation exceeds ' + budget(p) + ' points.')
  for (const [id, v] of Object.entries(p.cards)) {
    if (!blockIDs.includes(id)) throw Error('Unknown card ' + id)
    numeric(
      v,
      id,
      0,
      (id.endsWith('4') && p.asc < 2) || (id.startsWith('div') && !p.asc) ? 0 : p.asc ? 4 : 3,
    )
  }
  if (Object.values(p.cards).filter((x) => x === 4).length > p.ext.totalInf)
    throw Error('Total infernal cards must include your Archaeology cards.')
  return withObelisk(p)
}

function importStats(data, prior) {
  const s = data.stats
  const p = prior?.source === 'Example' || !prior ? blank() : structuredClone(prior)
  const fields = []
  for (const k of [
    'idols_array',
    'pet_quest_array',
    'pet_skin_set_b_array',
    'stars_star_level_array',
    'skill_tree_nodes_array',
    'fishing_legendary_tribute_levels_array',
  ]) {
    if (s[k] !== undefined && !Array.isArray(s[k])) throw Error('Invalid stats array ' + k)
  }
  function take(k, v, transform = (x) => x) {
    if (v === undefined) return
    if (!Number.isFinite(v) || v < 0 || (k !== 'infernalMulti' && !Number.isInteger(v)))
      throw Error('Invalid value for ' + external[k][0])
    p.ext[k] = transform(v)
    fields.push(k)
  }
  const enabled = (n) => Number(n > 0)
  if (s.obelisk_level !== undefined) delete p.priorObelisk
  take('obelisk', s.obelisk_level)
  if (s.idols_array) p.idols = s.idols_array.slice(0, 37)
  take('hestia', s.idols_array?.[24])
  take('hades', s.idols_array?.[34])
  take('axolotl', s.pet_quest_array?.[5], (n) => (s.pet_skin_set_b_array?.[5] === 0 ? -1 : n))
  take('dino', s.pet_quest_array?.[11], (n) => (s.pet_skin_set_b_array?.[11] === 0 ? -1 : n))
  take('lynx', s.stars_star_level_array?.[19])
  take('bonker', s.skill_tree_nodes_array?.[46], enabled)
  take('avada', s.skill_tree_nodes_array?.[47], enabled)
  take('geoduck', s.fishing_legendary_tribute_levels_array?.[6], enabled)
  take('quest22', s.world_4_quest_progress, (n) => Number(n >= 22))
  const statues = Array.from({ length: 9 }, (_, i) => s['statue_' + i + '_set3'])
  if (statues.every((n) => Number.isInteger(n) && n >= 0)) {
    take('gilded', statues.filter((x) => x >= 2).length)
    take('kromak', statues[8], (n) => Number(n >= 2))
  }
  if (fields.some((k) => components.includes(k)) && s.infernal_card_multi === undefined)
    p.ext.infernalMulti = 0
  take('infernalMulti', s.infernal_card_multi)
  // The bonus multiplier is independent of the all-set card count.
  take('totalInf', s.total_infernal_cards)
  if (fields.includes('totalInf')) p.totalInfChecked = true
  if (!fields.length) throw Error('No supported game stats found.')
  p.from = fields
  p.source = /^v?\d+(\.\d+){1,3}$/.test(data.version) ? data.version : 'Game export'
  return validate(p)
}

export function parseSave(text, prior) {
  let d
  try {
    d = JSON.parse(text.trim().replace(/^\uFEFF/, ''))
  } catch {
    throw Error('Invalid JSON. Paste the complete export.')
  }
  if (!d || typeof d !== 'object') throw Error('Expected a JSON object.')
  // A progress update changes only supplied game values. It can carry a
  // confirmed allocation without wiping a player's local cards or Speed Mod Pool.
  if (d.format === 'iom-tools/progress-1') {
    const p = prior && prior.source !== 'Example' ? structuredClone(prior) : blank()
    const q = d.profile
    if (!q?.up || typeof q.up !== 'object' || Array.isArray(q.up))
      throw Error('Missing upgrade levels.')
    for (const key of ['asc', 'level', 'record', 'stats']) p[key] = q[key]
    p.up = q.up
    p.pending = q.pending ?? []
    p.from = []
    for (const key of Object.keys(external))
      if (Object.hasOwn(q.ext ?? {}, key)) {
        p.ext[key] = q.ext[key]
        p.from.push(key)
      }
    if (p.from.includes('totalInf')) p.totalInfChecked = true
    if (p.from.includes('obelisk')) delete p.priorObelisk
    if (p.from.some((k) => components.includes(k)) && !p.from.includes('infernalMulti'))
      p.ext.infernalMulti = 0
    p.source = 'Progress'
    return validate(p)
  }
  if (d.format === 'iom-tools/1') {
    const q = d.profile,
      p = blank()
    if (!q?.ext) throw Error('Incomplete backup.')
    for (const key of ['asc', 'level', 'speed', 'record', 'stats', 'up', 'cards']) p[key] = q[key]
    for (const key of Object.keys(p.ext)) p.ext[key] = q.ext[key] ?? p.ext[key]
    if (q.totalInfChecked !== undefined) p.totalInfChecked = q.totalInfChecked
    if (q.infernalArch !== undefined) p.infernalArch = q.infernalArch
    if (q.priorObelisk !== undefined) p.priorObelisk = q.priorObelisk
    if (q.idols !== undefined) p.idols = q.idols
    if (q.fragments !== undefined) p.fragments = q.fragments
    p.source = 'Backup'
    p.pending = q.pending ?? []
    return validate(p)
  }
  if (d.stats && !Array.isArray(d.stats)) return importStats(d, prior)
  const entry = d.profiles?.find?.((v) => v.id === d.activeProfileId) ?? d.profiles?.[0]
  const q = entry?.data || d,
    base = q.settings || q
  if (!base.arch_level || !q.base_stats || !base.current_max_floor)
    throw Error('Choose an IoM stats export or an Archaeology profile.')
  const p = blank()
  p.asc = base.asc2_unlocked ? 2 : base.asc1_unlocked ? 1 : 0
  p.level = Number(base.arch_level)
  p.record = Number(base.current_max_floor)
  p.speed = Number(base.starting_speed_pool || 0)
  p.stats = keys.map((k) => Number(q.base_stats[k] ?? 0))
  for (const [k, v] of Object.entries(q.upgrade_levels ?? q.internal_upgrades ?? {})) {
    const i = parseInt(k, 10)
    if (Object.hasOwn(upgrades, i)) {
      p.up[i] = Math.min(Number(v), upCap(p, i))
      if (p.up[i] !== Number(v)) p.adjusted = (p.adjusted || 0) + 1
    }
  }
  p.cards = q.cards || {}
  const raw = q.external_levels || {},
    legacy = q.external_upgrades || {}
  // Earlier profile exports used the old account field labels as keys.
  const aliases = {
    axolotl: 'Axolotl Pet Quest Rank',
    dino: 'Dino Pet Quest Rank',
    founder: 'Founder Lounge',
    chests: 'Geoduck Tribute',
    bonker: 'Block Bonker Skill',
    avada: 'Avada Keda- Skill',
    ability: 'Arch Ability Card',
    geoduck: 'Geoduck Unlocked',
  }
  for (const [k, [name, , , row]] of Object.entries(external)) {
    if (diggyKeys.includes(k)) continue
    const v =
      (row == null ? undefined : raw[row]) ??
      legacy[aliases[k] ?? name] ??
      legacy[name.replace('idol', 'Idol')] ??
      (k === 'chests' ? legacy['Mythic chests owned'] : undefined)
    if (v !== undefined) p.ext[k] = Number(v)
  }
  p.ext.geoduck = Number(q.geoduck_unlocked ?? legacy['Geoduck Unlocked'] ?? p.ext.chests > 0)
  p.ext.totalInf = Number(base.total_infernal_cards ?? 0)
  if (base.total_infernal_cards != null) p.totalInfChecked = true
  p.ext.abilityPct = Math.abs(Number(q.arch_ability_infernal_bonus ?? 0))
  p.source = 'Archaeology'
  return validate(p)
}
