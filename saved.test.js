import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, demo, parseSave } from './profile.js'
import { loadProfile, saveProfile, key } from './saved.js'
import { upgradeRowsFor, matchesUpgrade, startView } from './editor.js'

function storage(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  const store = {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  })
  return store
}
function player() {
  const p = demo()
  p.source = 'Manual'
  p.record = 90
  p.idols = [11, 12, 13]
  p.up[30] = 12
  p.up[31] = 6
  p.pending = [30, 31]
  return p
}

test('A rank-only update preserves an earlier save, including card grades and balances', async (t) => {
  const store = storage(t)
  const before = player()
  before.fragments = [12, 34, 45, 22, 0, 1]
  store.setItem(key, JSON.stringify(before))
  const loaded = await loadProfile(assert.fail)
  loaded.profile.up[30]++
  const raw = saveProfile(loaded.profile, loaded.revision)
  assert.equal(raw, store.getItem(key))
  const saved = await loadProfile(assert.fail)
  assert.equal(saved.saved, true)
  before.up[30]++
  assert.deepEqual(saved.profile, before)
  const backup = parseSave(JSON.stringify({ format: 'iom-tools/1', profile: saved.profile }))
  assert.deepEqual(backup.up, before.up)
  assert.deepEqual(backup.cards, before.cards)
  assert.deepEqual(backup.fragments, before.fragments)
})

test('A bad local save recovers the last valid build and alerts the player', async (t) => {
  const store = storage(t)
  const first = player()
  const revision = saveProfile(first, null)
  const next = structuredClone(first)
  next.up[31]++
  saveProfile(next, revision)
  const bad = JSON.stringify({ ...next, stats: [7] })
  store.setItem(key, bad)
  const messages = []
  const restored = await loadProfile((m) => messages.push(m))
  assert.match(messages[0], /Recovered/)
  assert.deepEqual(restored.profile, first)
  assert.equal(store.getItem(key), bad)
  assert.equal(restored.saved, true)
  saveProfile(restored.profile, restored.revision)
  assert.deepEqual((await loadProfile(assert.fail)).profile, first)
})

test('Stale tabs, invalid profiles and denied writes leave the current profile intact', async (t) => {
  const store = storage(t)
  const p = player()
  const revision = saveProfile(p, null)
  assert.throws(() => saveProfile(blank(), null), /another tab/)
  assert.throws(() => saveProfile({ ...p, level: 0 }, revision))
  store.setItem = () => {
    throw Error('Quota')
  }
  assert.throws(() => saveProfile(blank(), revision), /Export JSON/)
  assert.equal(store.getItem(key), revision)
  store.getItem = () => {
    throw Error('Denied')
  }
  const empty = await loadProfile(() => {})
  assert.equal(empty.saved, false)
  assert.match(empty.message, /unavailable/)
  assert.throws(() => saveProfile(p, revision), /unavailable/)
})

test('An unavailable recovery slot does not prevent the main save', async (t) => {
  const store = storage(t)
  const write = store.setItem
  store.setItem = (name, value) => {
    if (name !== key) throw Error('Quota')
    write(name, value)
  }
  const p = player()
  saveProfile(p, null)
  assert.deepEqual((await loadProfile(assert.fail)).profile, p)
})

test('Upgrade filters follow level and stage limits and distinguish a confirmed unchanged rank', () => {
  const p = player()
  const q = structuredClone(p)
  q.up[30]++
  q.pending = []
  const { all, left, changed, check } = upgradeRowsFor(q, p)
  assert.ok(all.includes(30))
  assert.ok(!all.includes(55))
  assert.ok(!left.includes(10))
  assert.deepEqual(changed, [30, 31])
  assert.deepEqual(check, [])
  q.record = 1
  assert.ok(!upgradeRowsFor(q, p).all.includes(45))
  assert.ok(matchesUpgrade(11, 'xp gain'))
  assert.ok(matchesUpgrade(14, 'stamina mod'))
  assert.ok(matchesUpgrade(46, '#46 gleam'))
  assert.ok(!matchesUpgrade(19, '#46 gleam'))
  assert.ok(matchesUpgrade(20, 'damage critical'))
})

test('My Game starts on import once and reopens the saved build unless import was requested', async (t) => {
  storage(t)
  const fresh = await loadProfile(assert.fail)
  assert.equal(startView(fresh.profile), 'import')
  saveProfile(player(), fresh.revision)
  const returning = await loadProfile(assert.fail)
  assert.equal(startView(returning.profile), 'edit')
  assert.equal(startView(returning.profile, true), 'import')
})

test('Legacy saves without a source or list of imported fields still open for editing', async (t) => {
  const store = storage(t)
  const current = player()
  delete current.source
  delete current.from
  store.setItem(key, JSON.stringify(current))
  const loaded = await loadProfile(assert.fail)
  assert.equal(startView(loaded.profile), 'edit')
  assert.deepEqual(loaded.profile.from, [])
  assert.deepEqual(loaded.profile.stats, current.stats)
})
