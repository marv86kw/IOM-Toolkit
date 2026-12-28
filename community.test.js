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
