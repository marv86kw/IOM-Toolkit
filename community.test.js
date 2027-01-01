import test from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from './local-db.js'
import { onRequest } from './samples.js'
import { sample } from './pilot-data.js'
import { contribution } from './submission.js'

const site = 'https://test.invalid'
function api(env, path, p, origin = site) {
  return onRequest({
    env,
    request: new Request(
      site + '/api/' + path,
      p
        ? {
            method: 'POST',
            headers: { origin, 'content-type': 'application/json' },
            body: JSON.stringify(p),
          }
        : {},
    ),
  })
}
const note = (options = {}) => ({
  format: 'iom-feedback/1',
  id: crypto.randomUUID(),
  area: 'My Game',
  kind: 'bug',
  consent: true,
  message: 'Private test message.',
  publish: false,
  ...options,
})
const example = (from = '50k', to = '25k') =>
  sample(
    { before: { bank: from, rare: '1' }, after: { bank: to, rare: '2' } },
    {},
    { mode: 'rabbit', taps: 'none' },
  )
const report = (windows, credit) => ({ ...contribution({}, windows), credit, consent: true })
const publicNames = async (db) => {
  const res = await api(db, 'credits')
  assert.equal(res.status, 200)
  return (await res.json()).credits
}

test('new tables are created without modifying old samples or their totals', async () => {
  const db = openDatabase()
  await api(db, 'samples', report([example()]))
  assert.deepEqual(await publicNames(db), [])
  assert.deepEqual(await (await api(db, 'samples')).json(), { pending: 1, accepted: 0, excluded: 0 })
  assert.equal((await api(db, 'feedback')).status, 405)
  assert.equal((await api(db, 'credits', note())).status, 405)
})
test('feedback receipt is idempotent and stores only the intended fields', async () => {
  const db = openDatabase()
  const message = note({ image: 'never', profile: { version: 'other' }, discord: ' @User_01 ' })
  for (let i = 0; i < 2; i++) assert.equal((await api(db, 'feedback', message)).status, 202)
  const rows = db.sql.prepare('SELECT * FROM feedback').all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].discord, 'user_01')
  assert.equal(rows[0].status, 'pending')
  assert.equal(rows[0].public_opt_in, 0)
  assert.doesNotMatch(JSON.stringify(rows), /never|other/)
  assert.equal((await api(db, 'feedback', note())).status, 202)
  assert.equal(db.sql.prepare('SELECT count(*) n FROM feedback WHERE discord IS NULL').get().n, 1)
  db.sql.exec("UPDATE feedback SET status='reviewed', credit_approved=1")
  assert.deepEqual(await publicNames(db), [])
})
test('public names require opt-in and approval. No messages or IDs leave the inbox', async () => {
  const db = openDatabase()
  for (const kind of ['feedback', 'idea', 'bug']) {
    assert.equal(
      (await api(db, 'feedback', note({ discord: 'player.name', publish: true, kind }))).status,
      202,
    )
  }
  assert.deepEqual(await publicNames(db), [])
  db.sql.exec("UPDATE feedback SET status='reviewed'")
  assert.deepEqual(await publicNames(db), [])
  db.sql.exec('UPDATE feedback SET credit_approved=1')
  assert.deepEqual(await publicNames(db), [
    { category: 'bugs', discord: 'player.name' },
    { category: 'ideas', discord: 'player.name' },
  ])
  db.sql.exec("UPDATE feedback SET status='excluded'")
  assert.deepEqual(await publicNames(db), [])
})
test('anonymous and previously submitted captures cannot be claimed by another submitter', async () => {
  const db = openDatabase()
  const original = example(),
    next = example('25k', '2k')
  const credit = { discord: 'player_x', publish: true }
  assert.equal((await api(db, 'samples', report([original]))).status, 202)
  assert.equal((await api(db, 'samples', report([original, next, next], credit))).status, 202)
  assert.equal((await api(db, 'samples', report([next], { ...credit, discord: 'second' }))).status, 202)
  assert.deepEqual(await publicNames(db), [])
  const rows = db.sql.prepare('SELECT submission FROM samples').all()
  assert.equal(rows.length, 2)
  assert.doesNotMatch(JSON.stringify(rows), /player_x|second\"|discord/i)
  assert.equal(db.sql.prepare('SELECT count(*) n FROM sample_credits').get().n, 1)
  db.sql.exec("UPDATE samples SET status='accepted'")
  assert.deepEqual(await publicNames(db), [])
  db.sql.exec('UPDATE sample_credits SET credit_approved=1')
  assert.deepEqual(await publicNames(db), [{ category: 'data', discord: 'player_x' }])
  db.sql.exec("UPDATE samples SET status='excluded'")
  assert.deepEqual(await publicNames(db), [])
  db.sql.exec('DELETE FROM samples')
  assert.equal(db.sql.prepare('SELECT count(*) n FROM sample_credits').get().n, 0)
})
test('invalid credits, nonconsensual posts and oversized notes are rejected', async () => {
  const db = openDatabase()
  for (const bad of [
    { message: '  ' },
    { message: 'a'.repeat(801) },
    { area: 'Other' },
    { kind: 'comment' },
    { consent: false },
    { publish: true },
    { discord: 'a..b' },
    { discord: '<html>' },
    { discord: 'foo bar' },
    { id: 'a' },
  ])
    assert.equal((await api(db, 'feedback', note(bad))).status, 400)
  assert.equal((await api(db, 'feedback', note({ message: 'x'.repeat(7000) }))).status, 413)
  assert.equal((await api(db, 'feedback', note(), 'https://elsewhere.invalid')).status, 403)
  for (const bad of [
    { discord: 'name', publish: false },
    { publish: true, discord: '' },
    { discord: 'xx' },
  ])
    assert.equal((await api(db, 'samples', report([example()], bad))).status, 400)
  assert.equal((await api({}, 'feedback', note())).status, 503)
})
test('feedback volume limit counts new messages but permits a retry', async () => {
  const db = openDatabase()
  const first = note()
  await api(db, 'feedback', first)
  for (let n = 0; n < 29; n++) assert.equal((await api(db, 'feedback', note())).status, 202)
  assert.equal((await api(db, 'feedback', note())).status, 429)
  assert.equal((await api(db, 'feedback', first)).status, 202)
})

const rating = (changes = {}) => ({
  format: 'iom-rating/1',
  id: crypto.randomUUID(),
  consent: true,
  source: 'full',
  vote: 1,
  reason: null,
  inferred: 43,
  confirmed: 8,
  pending: 0,
  ...changes,
})

test('Import votes require a tap, store only allowed fields and never duplicate on retries or corrections', async () => {
  const db = openDatabase()
  const url = 'import-rating'
  const data = rating({ screen: 'private', profile: 'private', discord: 'private', version: 'private' })
  assert.equal((await api(db, url)).status, 405)
  assert.equal((await api(db, url, data, 'https://other.invalid')).status, 403)
  for (const bad of [
    { consent: false },
    { vote: 0 },
    { source: 'unknown' },
    { id: 'other' },
    { reason: 'upgrades' },
    { vote: -1, reason: 'other' },
    { confirmed: -1 },
    { pending: 1 },
    { pending: 0.5 },
    { inferred: 0, confirmed: 0 },
  ]) {
    assert.equal((await api(db, url, { ...data, ...bad })).status, 400)
  }
  for (const vote of [data, data, { ...data, vote: -1, reason: 'cards' }]) {
    assert.equal((await api(db, url, vote)).status, 202)
  }
  const rows = db.sql.prepare('SELECT * FROM import_ratings').all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].vote, -1)
  assert.equal(rows[0].reason, 'cards')
  assert.ok(!JSON.stringify(rows).includes('private'))
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM feedback').get().n, 0)
})

test('A previous database upgrades in place and rating limits do not block retries', async () => {
  const db = openDatabase()
  await api(db, 'feedback', note())
  db.sql.exec('DROP TABLE import_ratings')
  const first = rating()
  assert.equal((await api(db, 'import-rating', first)).status, 202)
  for (let i = 1; i < 60; i++) assert.equal((await api(db, 'import-rating', rating())).status, 202)
  assert.equal((await api(db, 'import-rating', rating())).status, 429)
  assert.equal((await api(db, 'import-rating', { ...first, vote: -1 })).status, 202)
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM feedback').get().n, 1)
})

test('Only approved, valid handles reach the API, once per category even on old rows', async () => {
  const db = openDatabase()
  await publicNames(db)
  const add = db.sql.prepare(
    "INSERT INTO feedback(id,kind,area,message,discord,public_opt_in,status,credit_approved) VALUES(?,?,'Dino','Private note',?,1,'reviewed',1)",
  )
  for (const value of [' @Test_01 ', 'test_01', 'wrong name', 'address@example.invalid', 'a..b'])
    add.run(crypto.randomUUID(), 'bug', value)
  add.run(crypto.randomUUID(), 'idea', 'Test_01')
  const response = await api(db, 'credits')
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await response.json(), { credits: [
    { category: 'bugs', discord: 'test_01' },
    { category: 'ideas', discord: 'test_01' },
  ] })
})

test('The Thank you page merges the public roster without losing other contributions', async () => {
  const { creditGroups } = await import('./thanks.js')
  const existing = { ideas: ['Adam', 'Pickle', 'Rainy'] }
  const rows = [
    {category: 'ideas', discord: '@PICKLE'},
    {category: 'data', discord: 'pickle'},
    {category: 'data', discord: ' @PiCkle '},
    {category: 'bugs', discord: 'player_b'},
    {category: 'bugs', discord: 'a..b'},
    {category: 'bugs', discord: 'player_a'},
    null, {category: 'creators', discord: 'fake'},
  ]
  assert.deepEqual(creditGroups(rows, existing), {bugs: ['player_a','player_b'], ideas: [], data: ['pickle']})
  assert.deepEqual(creditGroups([], existing), {bugs: [], ideas: [], data: []})
})
