import { withCommunity, ratingSummary, privateCorrections } from './community-db.js'
// Public verification key only. Replace to rotate and invalidate existing sessions.
const ownerPublic = {
  kty: 'EC',
  x: 's0QPd7Dq8DbBvA0_p9SadWd0Q3CNMoJ-B0fmhJdEZOk',
  y: '5o-wDzZmZepXIdtNysM2oeCpB05UOCzjq6r9LqFBr3k',
  crv: 'P-256',
}
const siteOrigin = 'https://iom-tools.pages.dev'
const ownerLifetime = 1800
const secureResponse = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
const denied = () => secureResponse({}, 401)
async function sessionDigest(token, key) {
  const bytes = new TextEncoder().encode(JSON.stringify([key.x, key.y, token]))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
}
// Only a verified, fresh, single-use proof can open a session. The private key
// never leaves the file owner's browser. Retain consumed nonces after logout.
async function unlockOwner(db, data, origin, key) {
  const { nonce, time, signature } = data
  if (
    !Number.isSafeInteger(time) ||
    Math.abs(Date.now() - time) > 90000 ||
    typeof nonce !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(nonce) ||
    typeof signature !== 'string' ||
    !/^[a-zA-Z0-9+/]{86}==$/.test(signature)
  )
    return denied()
  const pub = await crypto.subtle.importKey('jwk', key, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'verify',
  ])
  const message = JSON.stringify(['iom-owner/1', origin, nonce, time])
  if (
    !(await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pub,
      Uint8Array.from(atob(signature), (c) => c.charCodeAt(0)),
      new TextEncoder().encode(message),
    ))
  )
    return denied()
  const token = crypto.randomUUID() + crypto.randomUUID()
  const digest = await sessionDigest(token, key)
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS owner_sessions(nonce TEXT PRIMARY KEY, digest TEXT UNIQUE, expires INTEGER NOT NULL)',
    )
    .all()
  const result = await db.batch([
    db.prepare('DELETE FROM owner_sessions WHERE expires <= unixepoch()'),
    db
      .prepare(
        'INSERT OR IGNORE INTO owner_sessions(nonce,digest,expires) VALUES (?,?,unixepoch()+?) RETURNING expires',
      )
      .bind(nonce, digest, ownerLifetime),
  ])
  if (!result[1].results.length) return denied()
  return secureResponse({ token, ttl: ownerLifetime })
}
const reviewStates = {
  feedback: ['pending', 'reviewed', 'closed', 'excluded'],
  samples: ['pending', 'accepted', 'excluded'],
}
async function ownerList(db, kind, cursor) {
  if (!Number.isSafeInteger(cursor) || cursor < 0) return secureResponse({}, 400)
  const sql =
    kind === 'feedback'
      ? 'SELECT rowid AS seq,id,submitted_at AS date,kind,area,message,discord,public_opt_in AS consent,status,credit_approved AS approved FROM feedback WHERE rowid>? ORDER BY rowid LIMIT 60'
      : `SELECT s.rowid AS seq,s.capture AS id,s.recorded_day AS date,s.submission,s.status,c.discord,
    (c.discord IS NOT NULL) AS consent,coalesce(c.credit_approved,0) AS approved
    FROM samples s LEFT JOIN sample_credits c ON s.capture=c.capture
    WHERE s.rowid>? ORDER BY s.rowid LIMIT 60`
  const { results } = await db.prepare(sql).bind(cursor).all()
  return secureResponse({
    rows: results.map((r) => {
      if (kind === 'samples') r.submission = JSON.parse(r.submission)
      return r
    }),
    more: results.length === 60,
  })
}
async function moderateOwner(db, kind, data) {
  const { id, from, to, was, approve } = data
  const states = reviewStates[kind],
    sample = kind === 'samples'
  if (
    typeof id !== 'string' ||
    !id.length ||
    id.length > 1200 ||
    !states.includes(from) ||
    !states.includes(to) ||
    ![0, 1].includes(was) ||
    ![0, 1].includes(approve)
  )
    return secureResponse({}, 400)
  const eligible = sample ? to === 'accepted' : ['reviewed', 'closed'].includes(to)
  // Review first, publish only by a separate action. Dropping eligibility always revokes.
  if (approve && (!eligible || (!was && from !== to))) return secureResponse({}, 400)
  let updated
  if (!sample) {
    updated = await db
      .prepare(
        `UPDATE feedback SET status=?,credit_approved=?
      WHERE id=? AND status=? AND credit_approved=?
      AND (?=0 OR (public_opt_in=1 AND discord IS NOT NULL)) RETURNING status`,
      )
      .bind(to, approve, id, from, was, approve)
      .all()
  } else if (from === to) {
    updated = await db
      .prepare(
        `UPDATE sample_credits SET credit_approved=? WHERE capture=? AND credit_approved=?
      AND EXISTS(SELECT 1 FROM samples WHERE capture=? AND status='accepted') RETURNING credit_approved`,
      )
      .bind(approve, id, was, id)
      .all()
  } else {
    // Test both previous fields atomically. Revoke credit on an actual move out of accepted.
    const change = db
      .prepare(
        `UPDATE samples SET status=? WHERE capture=? AND status=?
      AND coalesce((SELECT credit_approved FROM sample_credits WHERE capture=?),0)=? RETURNING status`,
      )
      .bind(to, id, from, id, was)
    const revoke = db
      .prepare(
        `UPDATE sample_credits SET credit_approved=0 WHERE capture=?
       AND EXISTS(SELECT 1 FROM samples WHERE capture=? AND status!='accepted')`,
      )
      .bind(id, id)
    ;[updated] = await db.batch([change, revoke])
  }
  return updated.results.length ? secureResponse({ saved: true }) : secureResponse({}, 409)
}
export async function ownerRoute(request, db, key = ownerPublic, origin = siteOrigin) {
  const url = new URL(request.url)
  if (
    url.origin !== origin ||
    request.method !== 'POST' ||
    request.headers.get('origin') !== origin ||
    request.headers.get('content-type') !== 'application/json' ||
    url.search
  )
    return secureResponse({}, 403)
  const action = url.pathname.slice('/api/admin/'.length)
  const len = Number(request.headers.get('content-length'))
  if (len > 4096 || !request.body) return secureResponse({}, 413)
  try {
    const reader = request.body.getReader(),
      bytes = new Uint8Array(4096)
    let n = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (n + value.length > bytes.length) {
        await reader.cancel()
        return secureResponse({}, 413)
      }
      bytes.set(value, n)
      n += value.length
    }
    const data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, n)))
    if (!data || typeof data !== 'object') return secureResponse({}, 400)
    if (action === 'login') return await unlockOwner(db, data, origin, key)
    const authorization = request.headers.get('authorization') || ''
    if (!/^Bearer [a-f0-9-]{72}$/.test(authorization)) return denied()
    const digest = await sessionDigest(authorization.slice(7), key)
    const active = await db
      .prepare('SELECT 1 AS valid FROM owner_sessions WHERE digest=? AND expires>unixepoch()')
      .bind(digest)
      .first()
    if (!active) return denied()
    if (action === 'lock') {
      await db.prepare('UPDATE owner_sessions SET digest=NULL WHERE digest=?').bind(digest).all()
      return secureResponse({ locked: true })
    }

    if (action === 'corrections') {
      if (!Number.isSafeInteger(data.cursor) || data.cursor < 0) return secureResponse({}, 400)
      return secureResponse(await withCommunity(db, () => privateCorrections(db, data.cursor)))
    }
    if (action === 'ratings')
      return secureResponse({ rows: await withCommunity(db, () => ratingSummary(db)) })
    if (!Object.hasOwn(reviewStates, data.kind)) return secureResponse({}, 400)
    if (action === 'list') return await withCommunity(db, () => ownerList(db, data.kind, data.cursor))
    if (action === 'review') return await withCommunity(db, () => moderateOwner(db, data.kind, data))
    return secureResponse({}, 404)
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof TypeError) return secureResponse({}, 400)
    if (/no such table: (?:main\.)?owner_sessions/i.test(e.message)) return denied()
    return secureResponse({}, 503)
  }
}
