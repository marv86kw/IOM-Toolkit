// The network payload is smaller than a local report. Keep raw screenshots,
// file names, full saves, and unrelated game counters off the wire.
import { number, measures, labels, contextLabels, sample, imported, version } from './pilot-data.js'
import { external, diggyKeys } from './profile.js'
import { blockIDs } from './tables.js'

function check(flag) {
  if (!flag) throw Error('Review the setup, readings and test conditions.')
}
function fields(data, allowed, validate) {
  check(data && typeof data === 'object' && !Array.isArray(data))
  const out = {}
  for (const k of allowed) {
    if (data[k] == null) continue
    check(validate(data[k], k))
    out[k] = data[k]
  }
  return out
}
const statNames = ('level record stamina damage armorPen crit critMult superCrit superMult ' +
  'ultra ultraMult instant auto gold goldMult xp frag xpChance xpMod lootChance lootMod ' +
  'speedChance speedGain refundChance refundGain gleam gleamMult').split(' ')
const isStat = v => Number.isFinite(v) && v >= 0 && v <= 1e9
const isCardGrade = v => Number.isInteger(v) && v >= 0 && v <= 4
const isCounter = s => typeof s === 'string' && s.length <= 22 && number(s) !== null
function setup(p) {
  const out = {}
  if (p.level != null) {
    check(Number.isInteger(p.level) && p.level >= 1 && p.level <= 999)
    out.level = p.level
  }
  if (p.asc != null) {
    check([0,1,2].includes(p.asc))
    out.asc = p.asc
  }
  if (p.version) {
    check(typeof p.version === 'string' && version.test(p.version))
    out.version = p.version
  }
  if (p.allocation) {
    check(Array.isArray(p.allocation) && p.allocation.length === 7 &&
      p.allocation.every(v => Number.isInteger(v) && v >= 0 && v <= 55))
    out.allocation = p.allocation.slice()
  }
  if (p.confirmed) {
    check(p.checkedStats === true)
    out.checkedStats = true
    out.confirmed = fields(p.confirmed, statNames, isStat)
    out.screen = fields(p.screen || {}, statNames, isStat)
    check([null,'on','off'].includes(p.enrage ?? null))
    out.enrage = p.enrage ?? null
  }
  if (p.cards) {
    check(p.verifiedCards === true)
    out.cards = fields(p.cards, blockIDs, isCardGrade)
    check(Object.keys(out.cards).length === 28)
    out.verifiedCards = true
    out.cardScan = fields(p.cardScan || {}, blockIDs, isCardGrade)
  }
  const b = p.base
  if (b?.kind === 'backup') {
    // Reapply the simulator's complete build validation on both ends.
    out.base = imported(JSON.stringify({format:'iom-tools/1',profile:{
      level:b.level, record:b.record, asc:b.asc, speed:b.speedPool, stats:b.stats,
      up:b.upgrades, pending:b.unverified, cards:b.cards, ext:b.bonuses
    }}))
    check(out.level === b.level && out.asc === b.asc)
    if (out.cards) check(blockIDs.every(k => out.cards[k] === out.base.cards[k]))
  } else if (b) {
    check(b.kind === 'game')
    const bonuses = fields(b.bonuses,Object.keys(external),(v,k) =>
      Number.isFinite(v) && (!diggyKeys.includes(k) || Number.isInteger(v)) &&
      v >= external[k][2] && v <= external[k][1])
    if (bonuses.diggyUnlocked) check(diggyKeys.every(k => Object.hasOwn(bonuses,k)))
    out.base = { kind:'game', bonuses }
  }
  return out
}
const rowKeys = Object.keys(labels)
const ctxKeys = Object.keys(contextLabels)
function cleanWindow(s, level) {
  const pair = {sameLevel:s.levelUnchanged === true, levelUp:s.levelUp}
  const scan = {}
  for (const side of ['before','after']) {
    pair[side] = fields(s.digsite[side], ctxKeys, isCounter)
    if (level && pair[side].level && (side === 'before' || !s.levelUp)) check(+pair[side].level === level)
    for (const k of rowKeys) {
      if (!s.rows[k]) continue
      check(isCounter(s.rows[k][side]))
      pair[side][k] = s.rows[k][side]
    }
    scan[side] = fields(s.reader?.[side] || {}, rowKeys, isCounter)
  }
  const t = s.elapsedSeconds ?? null
  check(t === null || (Number.isFinite(t) && t > 0 && t < 1e6))
  const result = sample(pair, scan, {mode:s.mode, taps:s.manualTaps, seconds:t})
  check(result.rows.bank.delta >= 1000 && result.rows.bank.delta <= 1e10)
  // Optional snapshot of what the player saw. Never use it to score a fresh replay.
  if (s.forecast != null) {
    check(result.levelUp !== 'changed')
    const { source, version: release, n, rates } = s.forecast
    check(source === 'search' || source === 'replay')
    check(typeof release === 'string' && /^v[0-9]{1,3}\.[0-9]{1,4}\.[0-9]{1,4}$/.test(release))
    check(Number.isInteger(n) && n > 0 && n <= 100000)
    const clean = fields(rates, measures, v => Number.isFinite(v) && v >= 0 && v <= 1e30)
    check(Object.keys(clean).length === measures.length)
    result.forecast = {source, version:release, n, rates:clean}
  }
  return result
}
export function contribution(profile, windows) {
  check(Array.isArray(windows) && windows.length > 0 && windows.length <= 8)
  const safe = setup(profile)
  return {format:'iom-beta/1', profile:safe, windows:windows.map(w => cleanWindow(w,safe.level))}
}
// Same captures must count only once even if a later batch adds another window.
export function windowKey(s) {
  const pairs = rowKeys.map(k=>s.rows[k] ? [number(s.rows[k].before).value,number(s.rows[k].after).value] : null)
  return JSON.stringify(pairs)
}
