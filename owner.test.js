import test from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from './local-db.js'
import { ownerRoute } from './owner-api.js'
import { onRequest } from './samples.js'
import { demo } from './profile.js'
import { imported, sample } from './pilot-data.js'
import { contribution, windowKey } from './submission.js'
import { metrics, forecasts, distance, drift, evaluate } from './accuracy.js'
const origin = 'https://iom-tools.pages.dev'
async function setup() {
  const env = openDatabase()
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey)
  let token
  const send = (route, data = {}, site = origin, auth = token) =>
    ownerRoute(
      new Request(origin + '/api/admin/' + route, {
        method: 'POST',
        headers: {
          origin: site,
          'content-type': 'application/json',
          authorization: 'Bearer ' + auth,
        },
        body: JSON.stringify(data),
      }),
      env.DB,
      pub,
      origin,
      env.DEBUG_CROPS,
    )
  async function proof(time = Date.now()) {
    const nonce = crypto.randomUUID()
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      new TextEncoder().encode(JSON.stringify(['iom-owner/1', origin, nonce, time])),
    )
    return { nonce, time, signature: Buffer.from(sig).toString('base64') }
  }
  const login = async () => {
    const p = await proof()
    const r = await send('login', p)
    assert.equal(r.status, 200)
    token = (await r.json()).token
    return p
  }
  const submit = async (route, data) =>
    assert.equal(
      (
        await onRequest({
          env,
          request: new Request(origin + '/api/' + route, {
            method: 'POST',
            headers: { origin, 'content-type': 'application/json' },
            body: JSON.stringify({ ...data, consent: true }),
          }),
        })
      ).status,
      202,
    )
  const names = async () =>
    (await (await onRequest({ env, request: new Request(origin + '/api/credits') })).json()).credits
  return { login, send, proof, submit, names, env }
}
test('Only fresh owner proofs create sessions. Lock, expiry and stale proofs block access.', async () => {
  const { send, login, env, proof } = await setup()
  const list = { kind: 'feedback', cursor: 0 }
  assert.equal((await send('list', list)).status, 401)
  assert.equal((await send('review', {})).status, 401)
  assert.equal((await send('login', await proof(Date.now() - 120000))).status, 401)
  assert.equal(
    (await send('login', { ...(await proof()), nonce: crypto.randomUUID() })).status,
    401,
  )
  const once = await login()
  assert.equal((await send('login', once)).status, 401)
  assert.equal((await send('list', list, 'https://example.com')).status, 403)
  const response = await send('list', list)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Cache-Control'), /no-store/)
  assert.equal((await send('lock')).status, 200)
  assert.equal((await send('list', list)).status, 401)
  assert.equal((await send('login', once)).status, 401)
  await login()
  env.sql.exec('UPDATE owner_sessions SET expires=1')
  assert.equal((await send('list', list)).status, 401)
})
test('Ordinary feedback review keeps consent and publication separate. Stale edits fail.', async () => {
  const { login, send, submit, names } = await setup()
  await login()
  for (const publish of [false, true]) {
    const id = crypto.randomUUID()
    await submit('feedback', {
      format: 'iom-feedback/1',
      id,
      kind: 'bug',
      area: 'Planner',
      message: 'test',
      discord: 'test_handle',
      publish,
    })
    const base = { kind: 'feedback', id, from: 'pending', to: 'reviewed', was: 0, approve: 0 }
    const update = async (data) => (await send('review', { ...base, ...data })).status
    assert.equal(await update({ approve: 1 }), 400)
    assert.equal(await update({}), 200)
    assert.equal(await update({}), 409)
    assert.equal(await update({ from: 'reviewed', approve: 1 }), publish ? 200 : 409)
    assert.equal((await names()).length, Number(publish))
    if (publish) {
      assert.equal(await update({ from: 'reviewed', was: 1, to: 'excluded' }), 200)
      assert.deepEqual(await names(), [])
    }
  }
})
const reviewAndCredit = (kind, id) => ({
  kind, id, from: 'pending', to: kind === 'feedback' ? 'reviewed' : 'accepted',
  was: 0, approve: 1, publishOnReview: true,
})
test('Combined feedback review requires an explicit action and the original public opt-in', async () => {
  const { login, send, submit, names, env } = await setup()
  await login()
  const add = async (kind, publish, discord) => {
    const id = crypto.randomUUID()
    await submit('feedback', {
      format: 'iom-feedback/1', id, kind, publish, discord, area: 'Planner', message: 'private',
    })
    return reviewAndCredit('feedback', id)
  }
  const note = await add('feedback', true, ' @Player_01 ')
  for (const change of [
    { publishOnReview: 'true' }, { publishOnReview: 1 }, { publishOnReview: false },
    { to: 'closed' }, { to: 'excluded' }, { from: 'reviewed' }, { approve: 0 }, { was: 1 },
  ]) assert.equal((await send('review', { ...note, ...change })).status, 400)
  const malformed = await add('idea', true, 'legacy')
  env.sql.prepare('UPDATE feedback SET discord=? WHERE id=?').run('bad..name', malformed.id)
  for (const row of [await add('bug', false, 'private_name'), await add('idea', false), malformed]) {
    assert.equal((await send('review', { ...row, discord: 'other', consent: 1 })).status, 409)
    assert.equal(env.sql.prepare('SELECT status FROM feedback WHERE id=?').get(row.id).status, 'pending')
  }
  assert.deepEqual(await names(), [])
  assert.equal((await send('review', note)).status, 200)
  assert.equal((await send('review', note)).status, 409)
  assert.equal((await send('review', await add('idea', true, 'player_01'))).status, 200)
  const bug = await add('bug', true, 'reporter')
  assert.equal((await send('review', bug)).status, 200)
  assert.deepEqual(await names(), [
    { category: 'bugs', discord: 'reporter' },
    { category: 'ideas', discord: 'player_01' },
  ])
  const close = { kind: 'feedback', id: bug.id, from: 'reviewed', to: 'closed', was: 1, approve: 1 }
  assert.equal((await send('review', close)).status, 200)
  assert.equal((await names()).length, 2)
  assert.equal((await send('review', { ...close, from: 'closed', to: 'excluded', approve: 0 })).status, 200)
  assert.equal((await send('review', bug)).status, 409)
  assert.deepEqual(await names(), [{ category: 'ideas', discord: 'player_01' }])
})
function windowData() {
  const p = demo(),
    base = imported(JSON.stringify({ format: 'iom-tools/1', profile: p }))
  const w = sample(
    { before: { bank: '40k', rare: '60' }, after: { bank: '20k', rare: '160' } },
    {},
    { mode: 'rabbit', taps: 'none' },
  )
  return contribution({ base, level: p.level, asc: p.asc }, [w])
}
test('Test data updates totals, cannot invent credit and withdraws published names on reopening', async () => {
  const { login, send, submit, names, env } = await setup()
  await login()
  const data = windowData()
  const prediction = {
    source: 'search',
    n: 250,
    version: 'v0.5.1',
    rates: { com: 1, rare: 2, epic: 3, leg: 4, myth: 5, div: 6, xp: 7 },
  }
  data.windows[0].forecast = prediction
  await submit('samples', { ...data, credit: { publish: true, discord: 'example' } })
  const id = windowKey(data.windows[0])
  const listed = await (await send('list', { kind: 'samples', cursor: 0 })).json()
  assert.equal(listed.rows[0].id, id)
  assert.deepEqual(listed.rows[0].submission.windows[0].forecast, prediction)
  delete data.windows[0].forecast
  await submit('samples', data)
  assert.equal((await (await send('list', { kind: 'samples', cursor: 0 })).json()).rows.length, 1)
  const change = async (from, to, was = 0, approve = 0) =>
    (await send('review', { kind: 'samples', id, from, to, was, approve })).status
  assert.equal(await change('pending', 'accepted', 0, 1), 400)
  assert.equal(await change('pending', 'accepted'), 200)
  assert.equal(env.sql.prepare('SELECT accepted FROM totals').get().accepted, 1)
  assert.equal(await change('accepted', 'accepted', 0, 1), 200)
  assert.equal(await change('accepted', 'pending'), 409)
  assert.equal((await names()).length, 1)
  assert.equal(await change('accepted', 'pending', 1), 200)
  assert.deepEqual(await names(), [])
  assert.equal(await change('pending', 'accepted'), 200)
  assert.deepEqual(await names(), [])
})
test('Accept and credit is atomic, retains one sample and cannot revive withdrawn credit on retry', async () => {
  const { login, send, submit, names, env } = await setup()
  await login()
  const data = windowData()
  await submit('samples', { ...data, credit: { publish: true, discord: '@Tester' } })
  const id = windowKey(data.windows[0])
  const publish = reviewAndCredit('samples', id)
  const totals = () => ({ ...env.sql.prepare('SELECT pending, accepted FROM totals').get() })
  const review = async (r) => (await send('review', r)).status
  for (const change of [{ to: 'excluded' }, { was: 1 }, { approve: 0 }, { from: 'accepted' }])
    assert.equal(await review({ ...publish, ...change }), 400)
  env.sql.exec(`CREATE TRIGGER interrupt_publish BEFORE UPDATE ON sample_credits
    BEGIN SELECT RAISE(ABORT, 'Simulated database failure'); END`)
  assert.equal(await review(publish), 503)
  assert.deepEqual(totals(), { pending: 1, accepted: 0 })
  assert.deepEqual(await names(), [])
  env.sql.exec('DROP TRIGGER interrupt_publish')
  assert.equal(await review(publish), 200)
  assert.equal(await review(publish), 409)
  assert.deepEqual(totals(), { pending: 0, accepted: 1 })
  assert.deepEqual(await names(), [{ category: 'data', discord: 'tester' }])
  const revoke = { kind: 'samples', id, from: 'accepted', to: 'accepted', was: 1, approve: 0 }
  assert.equal(await review(revoke), 200)
  assert.equal(await review(publish), 409)
  assert.deepEqual(await names(), [])
  assert.equal(await review({ ...revoke, to: 'pending', was: 0 }), 200)
  assert.equal(await review({ ...revoke, from: 'pending', was: 0 }), 200)
  assert.equal(await review(publish), 409)
  assert.deepEqual(totals(), { pending: 0, accepted: 1 })
  assert.deepEqual(await names(), [])
})
test('A sample cannot be accepted with a missing, malformed or already approved attribution', async () => {
  const { login, send, submit, names, env } = await setup()
  await login()
  const data = windowData()
  await submit('samples', data)
  await submit('samples', { ...data, credit: { publish: true, discord: 'late_claim' } })
  const id = windowKey(data.windows[0])
  const publish = reviewAndCredit('samples', id)
  const conflict = async () => {
    assert.equal((await send('review', publish)).status, 409)
    assert.equal(env.sql.prepare('SELECT status FROM samples').get().status, 'pending')
    assert.deepEqual(await names(), [])
  }
  await conflict()
  assert.equal(env.sql.prepare('SELECT count(*) AS n FROM sample_credits').get().n, 0)
  env.sql.prepare('INSERT INTO sample_credits(capture, discord) VALUES (?,?)').run(id, 'bad name')
  await conflict()
  env.sql.exec("UPDATE sample_credits SET discord='player',credit_approved=1")
  await conflict()
})
test('Rates use accepted matched conditions, handle resolution and actual zero, and reproduce predictions', () => {
  const a = { status: 'accepted', date: '2026-04-01', seq: 1, submission: windowData() }
  const b = structuredClone(a)
  b.submission.windows[0].manualTaps = 'some'
  const c = structuredClone(a)
  c.submission.profile.base.unverified = [1]
  const result = evaluate([a, b, c, { ...a, status: 'excluded' }], 'rare', false, '')
  assert.equal(result.summary.n, 1)
  assert.equal(result.summary.observed, 5)
  assert.equal(result.summary.predicted, evaluate([a], 'rare', false, '').summary.predicted)
  assert.equal(evaluate([a], 'rare', true, '').summary, null)
  assert.equal(evaluate([a], 'xp', false, '').summary, null)
  assert.equal(metrics([{ actual: 0, sim: 1 }]).bias, null)
  const m = metrics([
    { actual: 1, sim: 2 },
    { actual: 3, sim: 2 },
  ])
  assert.equal(m.wape, 50)
  assert.equal(m.bias, 0)
  assert.equal(m.mae, 1)
})
test('Holdout uses strictly earlier days and other builds only. Drift handles ties.', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    date: i < 10 ? '2026-04-01' : '2026-04-02',
    build: i,
    level: 1,
    stamina: 100,
    bank: 1000,
    points: [0],
    sim: 2,
    actual: i < 10 ? 1 : 9,
  }))
  const predicted = forecasts(rows)
  assert.equal(predicted[9].neighbors, undefined)
  assert.equal(predicted[10].neighbors, 1)
  assert.equal(predicted[10].baseline, 1)
  assert.equal(
    forecasts([...rows.slice(0, 5), { ...rows[10], build: 1 }]).at(-1).neighbors,
    undefined,
  )
  assert.equal(distance([1, 1], [1]), 0)
  assert.equal(drift(rows.slice(1)), null)
  assert.equal(drift(rows).shifts[2].d, 1)
})

test('Only an unlocked owner sees aggregate import feedback, split by input source', async () => {
  const { login, send, submit } = await setup()
  assert.equal((await send('ratings')).status, 401)
  await login()
  assert.deepEqual(await (await send('ratings')).json(), { rows: [] })
  for (const source of ['full', 'manual', 'full']) {
    const data = {
      format: 'iom-rating/1',
      id: crypto.randomUUID(),
      source,
      vote: -1,
      reason: 'upgrades',
      inferred: 40,
      confirmed: 4,
      pending: 7,
    }
    await submit('import-rating', data)
  }
  const { rows } = await (await send('ratings')).json()
  const full = rows.find((r) => r.source === 'full')
  assert.equal(rows.length, 2)
  assert.equal(full.votes, 2)
  assert.equal(full.positive, 0)
  assert.equal(full.upgrades, 2)
  assert.equal(full.inferred, 80)
  assert.ok(!('id' in full))
  await send('lock')
  assert.equal((await send('ratings')).status, 401)
})

test('Correction receipts are idempotent, private and independent of public credits and ratings', async () => {
  const { send, login, submit, names } = await setup()
  const items = [
    { kind: 'stat', key: 'record', before: 12, after: 13 },
    { kind: 'inference', key: '9', before: 3, after: 2, evidence: { damage: 14 } },
  ]
  const input = {
    format: 'iom-corrections/1',
    id: crypto.randomUUID(),
    level: 6,
    asc: 0,
    items,
    discord: 'discard',
  }
  for (let i = 0; i < 2; i++) await submit('import-corrections', input)
  assert.equal((await send('corrections', { cursor: 0 })).status, 401)
  await login()
  const { rows, more } = await (await send('corrections', { cursor: 0 })).json()
  assert.equal(rows.length, 1)
  assert.equal(more, false)
  assert.deepEqual(rows[0].items, items)
  assert.equal(rows[0].discord, undefined)
  assert.equal(rows[0].id, undefined)
  assert.deepEqual((await (await send('corrections', { cursor: rows[0].seq })).json()).rows, [])
  assert.deepEqual(await names(), [])
})

test('Only a current owner file session may set up or remove a passkey', async () => {
  const { send, login, env } = await setup()
  for (const action of ['passkey-create', 'passkey-status', 'passkey-enroll', 'passkey-remove'])
    assert.equal((await send(action)).status, 401)
  assert.deepEqual(await (await send('passkey-options')).json(), { options: null })
  await login()
  assert.deepEqual(await (await send('passkey-status')).json(), { enrolled: false })
  const { options } = await (await send('passkey-create')).json()
  assert.equal(options.rp.id, new URL(origin).hostname)
  assert.equal(options.authenticatorSelection.userVerification, 'required')
  assert.equal(options.authenticatorSelection.residentKey, 'required')
  const incomplete = {
    challenge: options.challenge,
    response: { id: 'a', rawId: 'a', response: {} },
  }
  await login()
  const outstanding = () => env.sql.prepare('SELECT count(*) AS n FROM owner_challenges').get().n
  assert.equal((await send('passkey-enroll', incomplete)).status, 400)
  assert.equal(outstanding(), 1)
  const second = await (await send('passkey-create')).json()
  assert.notEqual(second.options.challenge, options.challenge)
  assert.equal(outstanding(), 2)
  assert.equal(
    (await send('passkey-enroll', { ...incomplete, challenge: second.options.challenge })).status,
    400,
  )
  assert.equal(outstanding(), 1)
  assert.equal((await send('passkey-remove')).status, 200)
  assert.equal(outstanding(), 0)
  assert.equal((await send('passkey-login', incomplete)).status, 401)
  await send('lock')
  assert.equal((await send('passkey-create')).status, 401)
})

test('Passkey mode requires device verification, expires challenges and respects removal', async () => {
  const { send, login, env } = await setup()
  await login()
  await send('passkey-create')
  env.sql.exec(
    `INSERT INTO owner_passkeys SELECT owner,'cred',handle,'pub',0 FROM owner_challenges LIMIT 1`,
  )
  const { options } = await (await send('passkey-options')).json()
  assert.equal(options.userVerification, 'required')
  assert.equal(options.rpId, new URL(origin).hostname)
  assert.equal((await send('passkey-create')).status, 409)
  env.sql.exec("UPDATE owner_challenges SET expires=0 WHERE purpose='get'")
  const body = {
    challenge: options.challenge,
    response: { id: 'cred', rawId: 'cred', response: {} },
  }
  assert.equal((await send('passkey-login', body)).status, 401)
  assert.deepEqual(await (await send('passkey-status')).json(), { enrolled: true })
  env.sql.exec("UPDATE owner_sessions SET nonce='pk:unit'")
  for (const action of ['passkey-create', 'passkey-status', 'passkey-enroll', 'passkey-remove'])
    assert.equal((await send(action)).status, 401)
  await login()
  assert.equal((await send('passkey-remove')).status, 200)
  assert.equal(
    env.sql.prepare("SELECT digest FROM owner_sessions WHERE nonce='pk:unit'").get().digest,
    null,
  )
  assert.deepEqual(await (await send('passkey-options')).json(), { options: null })
})

test('Private reports require an owner session and stay out of the community', async () => {
  const { send, login, env } = await setup()
  const entry = sample(
    { before: { bank: '50k', rare: '120' }, after: { bank: '30k', rare: '134' } },
    {},
    { mode: 'rabbit', taps: 'none' },
  )
  const data = {
    format: 'iom-tools/field-1',
    profile: { level: 96 },
    windows: [entry],
    extra: 'ignored',
    reconstructed: true,
  }
  env.sql.prepare("INSERT INTO owner_lab_reports VALUES ('latest',?)").run(JSON.stringify(data))
  assert.equal((await send('private-report')).status, 401)
  await login()
  const r = await send('private-report')
  assert.equal(r.status, 200)
  assert.match(r.headers.get('cache-control'), /no-store/)
  const { report } = await r.json()
  assert.equal(report.reconstructed, true)
  assert.equal(report.windows[0].rows.rare.delta, 14)
  assert.equal(report.extra, undefined)
  assert.equal(env.sql.prepare('SELECT count(*) AS n FROM samples').get().n, 0)
  assert.equal(env.sql.prepare('SELECT accepted FROM totals').get().accepted, 0)
  await send('lock')
  assert.equal((await send('private-report')).status, 401)
})

test('Dev report and staging use the same revocable session, with no arbitrary uploads', async () => {
  const { login, send, env }=await setup()
  const {devPins}=await import('./dev-pins.js')
  for (const name of ['benchmark','staging']) {
    assert.equal((await send('dev-'+name)).status,401)
    assert.equal((await send('dev-put-'+name,{payload:'YWJj'})).status,401)
  }
  await login()
  assert.equal((await send('dev-staging')).status,404)
  assert.equal((await send('dev-put-staging',{payload:'YWJj'})).status,422)
  assert.equal((await send('dev-put-staging',{payload:'x'.repeat(950000)})).status,413)
  assert.equal((await send('dev-put-other',{payload:'YWJj'})).status,404)
  env.sql.exec('CREATE TABLE owner_dev_artifacts(name TEXT PRIMARY KEY,pin TEXT,payload TEXT)')
  for (const name of ['staging','benchmark']){
    env.sql.prepare('INSERT INTO owner_dev_artifacts VALUES(?,?,?)').run(name,devPins[name],'test')
    const r=await send('dev-'+name)
    assert.equal(r.status,200)
    assert.match(r.headers.get('Cache-Control'),/private, no-store/)
    assert.deepEqual(await r.json(),{payload:'test'})
  }
  env.sql.exec("UPDATE owner_dev_artifacts SET pin='retired'")
  assert.equal((await send('dev-staging')).status,404)
  await send('lock')
  assert.equal((await send('dev-benchmark')).status,401)
  assert.equal((await send('dev-staging')).status,401)
  const shell=await onRequest({request:new Request(origin+'/api/dev-frame'),env})
  assert.match(shell.headers.get('Content-Security-Policy'),/sandbox allow-scripts allow-forms allow-downloads;/)
  assert.doesNotMatch(shell.headers.get('Content-Security-Policy'),/allow-same-origin/)
  assert.doesNotMatch(await shell.text(),/owner_dev_artifacts|Dino|benchmark/)
})

test('Debug crop requires its own consent, stays private and disappears on review or expiry',async()=>{
 const {env,send,login,names}=await setup()
 const rgb='A'.repeat(338*24*4)
 const payload={format:'iom-crop/1',kind:'total',key:'totalInf',before:313,after:314,consent:true,rgb}
 const post=(delta={},from=origin)=>onRequest({env,request:new Request(origin+'/api/debug-crop',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify({...payload,...delta})})})
 assert.equal((await post()).status,503)
 const available=async()=> (await onRequest({env,request:new Request(origin+'/api/debug-crop')})).json()
 assert.deepEqual(await available(),{available:false})
 const files=new Map()
 env.DEBUG_CROPS={
  async put(k,v,opts){files.set(k,[JSON.parse(v),opts.expiration])},
  async get(k){return files.get(k)?.[0]},
  async delete(k){files.delete(k)}
 }
 assert.deepEqual(await available(),{available:true})
 for(const bad of [{consent:false},{consent:undefined},{after:313},{rgb:'A'},{key:'image'},{after:1.3},{rgb:rgb.slice(1)+'!'}])assert.equal((await post(bad)).status,400)
 assert.equal((await post({},'https://other.invalid')).status,403)
 assert.equal(files.size,0)
 assert.equal((await post({name:'omit',source:'omit'})).status,202)
 assert.equal(files.size,1)
 const [crop,until]=[...files.values()][0]
 assert.ok(Math.abs(until-Date.now()/1000-72*3600)<5)
 assert.deepEqual(Object.keys(crop).sort(),['after','before','expires','key','kind','rgb','version'])
 assert.equal((await send('crop-list')).status,401)
 assert.deepEqual(await names(),[])
 await login()
 const api=async(route,id)=>(await send('crop-'+route,{id})).json()
 const id=(await api('list')).rows[0].id
 assert.deepEqual((await api('read',id)).tile,crop)
 const del=env.DEBUG_CROPS.delete
 env.DEBUG_CROPS.delete=async()=>{throw Error('offline')}
 assert.ok(!(await api('reviewed',id)).deleted)
 assert.ok(!(await api('read',id)).tile)
 env.DEBUG_CROPS.delete=del
 assert.equal((await api('reviewed',id)).deleted,true)
 assert.equal(files.size,0)
 assert.ok(!(await api('read',id)).tile)
 await post({before:null})
 const second=(await api('list')).rows[0].id
 env.sql.exec('UPDATE crop_queue SET expires=1')
 assert.ok(!(await api('read',second)).tile)
 assert.equal((await api('list')).rows.length,0)
})

test('The owner can save and reopen only the pinned study until the session is locked', async (t) => {
  const { login, send } = await setup()
  const { devPins } = await import('./dev-pins.js')
  const { unpack } = await import('./dev.js')
  const { gzipSync } = await import('node:zlib')
  const { createHash } = await import('node:crypto')
  const html = '<p>' + Array.from({ length: 3000 }, (_, i) => i).join(' ') + '</p>'
  const payload = gzipSync(html).toString('base64')
  assert.ok(payload.length > 4096)
  const original = devPins.study
  assert.match(original, /^[A-Za-z0-9+/]{43}=$/)
  t.after(() => { devPins.study = original })
  devPins.study = createHash('sha256').update(payload).digest('base64')

  async function checkLocked() {
    assert.equal((await send('dev-study')).status, 401)
    assert.equal((await send('dev-put-study', { payload })).status, 401)
  }
  await checkLocked()
  await login()
  assert.equal((await send('dev-study')).status, 404)
  assert.equal((await send('dev-put-study', { payload }, 'https://other.invalid')).status, 403)
  assert.equal((await send('dev-put-study', { payload: 'x'.repeat(950000) })).status, 413)
  assert.equal((await send('dev-put-study', { payload: 'YWJj' })).status, 422)
  const write = await send('dev-put-study', { payload })
  assert.equal(write.status, 200)
  assert.deepEqual(await write.json(), { saved: true })
  const read = await send('dev-study')
  assert.equal(read.status, 200)
  assert.match(read.headers.get('Cache-Control'), /private, no-store/)
  assert.deepEqual(await read.json(), { payload })
  assert.equal(await unpack(async (route, data) => (await send(route, data)).json(), 'study'), html)
  for (const name of ['staging', 'benchmark']) assert.equal((await send('dev-' + name)).status, 404)
  devPins.study = original
  assert.equal((await send('dev-study')).status, 404)
  await send('lock')
  await checkLocked()
})

test('The study frame is isolated and closing it discards late loads and failures', async (t) => {
  const { study } = await import('./dev.js')
  const { gzipSync } = await import('node:zlib')
  const html = '<p>Test study</p>'
  const payload = gzipSync(html).toString('base64')
  const mounted = Promise.withResolvers()
  const messages = []
  let current
  const root = {
    replaceChildren(frame) {
      current = frame
      if (frame) mounted.resolve(frame)
      else this.textContent = ''
    },
  }
  const prior = globalThis.document
  t.after(() => {
    if (prior === undefined) delete globalThis.document
    else globalThis.document = prior
  })
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'iframe')
      return {
        setAttribute(key, value) { this[key] = value },
        addEventListener(type, handler) { this[type] = handler },
        contentWindow: { postMessage(value) { messages.push(value) } },
      }
    },
  }
  const close = study(root, async (name) => {
    assert.equal(name, 'dev-study')
    return { payload }
  })
  const frame = await mounted.promise
  assert.equal(frame.src, '/api/dev-frame')
  assert.equal(frame.sandbox, 'allow-scripts allow-forms allow-downloads')
  frame.load()
  close()
  assert.equal(current, undefined)
  frame.load()
  assert.deepEqual(messages, [{ preview: html }])

  const pending = Promise.withResolvers()
  const cancel = study(root, () => pending.promise)
  cancel()
  pending.reject(new Error('Session expired'))
  await new Promise((done) => setImmediate(done))
  assert.equal(root.textContent, '')
  assert.equal(current, undefined)
})
