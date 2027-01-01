import { privateTiles } from './crop-store.js'
import { artifact } from './dev-store.js'
import { contribution } from './submission.js'
import { withCommunity, ratingSummary, privateCorrections } from './community-db.js'
import { discordName } from './community-rules.js'
import {
  setupPasskeys,
  registered,
  startPasskey,
  finishPasskey,
  revokePasskey,
} from './passkeys.js'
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
  const pub = await crypto.subtle.importKey(
    'jwk',
    key,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )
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
  return issueSession(db, key, nonce)
}
async function issueSession(db, key, nonce, proof = null) {
  const token = crypto.randomUUID() + crypto.randomUUID()
  const digest = await sessionDigest(token, key)
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS owner_sessions(nonce TEXT PRIMARY KEY, digest TEXT UNIQUE, expires INTEGER NOT NULL)',
    )
    .all()
  if (proof) {
    const owner = await sessionDigest('passkey', key)
    // Require a still-enrolled credential at the instant the session is issued.
    // D1 executes the counter and session changes in a single transaction.
    const result = await db.batch([
      db.prepare('DELETE FROM owner_sessions WHERE expires<=unixepoch()'),
      db
        .prepare(
          `INSERT INTO owner_sessions(nonce,digest,expires) SELECT ?,?,unixepoch()+?
        FROM owner_passkeys WHERE owner=? AND credential=? AND handle=? AND counter=? RETURNING expires`,
        )
        .bind(nonce, digest, ownerLifetime, owner, proof.id, proof.handle, proof.previous),
      db
        .prepare(
          'UPDATE owner_passkeys SET counter=? WHERE owner=? AND credential=? AND handle=? AND counter=?',
        )
        .bind(proof.counter, owner, proof.id, proof.handle, proof.previous),
    ])
    if (!result[1].results.length) return denied()
    return secureResponse({ token, ttl: ownerLifetime })
  }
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
  const { id, from, to, was, approve, publishOnReview = false } = data
  const states = reviewStates[kind],
    sample = kind === 'samples'
  if (
    typeof id !== 'string' ||
    !id.length ||
    id.length > 1200 ||
    !states.includes(from) ||
    !states.includes(to) ||
    ![0, 1].includes(was) ||
    ![0, 1].includes(approve) ||
    typeof publishOnReview !== 'boolean'
  )
    return secureResponse({}, 400)
  const eligible = (status) =>
    sample ? status === 'accepted' : ['reviewed', 'closed'].includes(status)
  // Only an explicit owner action can grant first-time credit while reviewing.
  if (publishOnReview) {
    if (from !== 'pending' || to !== (sample ? 'accepted' : 'reviewed') || was !== 0 || approve !== 1)
      return secureResponse({}, 400)
  } else if (approve && (!eligible(to) || (from !== to && (!was || !eligible(from)))))
    return secureResponse({}, 400)
  // Check old records against the same rules as new submissions. Match the
  // exact stored name again in the write so an intervening change cannot win.
  let discord = null
  if (approve) {
    const request = await db
      .prepare(
        sample
          ? 'SELECT discord FROM sample_credits WHERE capture=?'
          : 'SELECT discord FROM feedback WHERE id=? AND public_opt_in=1',
      )
      .bind(id)
      .first()
    try {
      discordName(request?.discord)
    } catch {
      return secureResponse({}, 409)
    }
    discord = request.discord
  }
  let updated
  if (!sample) {
    updated = await db
      .prepare(
        `UPDATE feedback SET status=?,credit_approved=?
      WHERE id=? AND status=? AND credit_approved=?
      AND (?=0 OR (public_opt_in=1 AND discord=?)) RETURNING status`,
      )
      .bind(to, approve, id, from, was, approve, discord)
      .all()
  } else if (publishOnReview) {
    // Both writes run in one D1 transaction. changes() links the second
    // update to this request, even when a stale retry finds an accepted sample.
    const accept = db
      .prepare(
        `UPDATE samples SET status='accepted' WHERE capture=? AND status='pending'
        AND EXISTS(SELECT 1 FROM sample_credits WHERE capture=? AND discord=? AND credit_approved=0)
        RETURNING status`,
      )
      .bind(id, id, discord)
    const publish = db
      .prepare(
        `UPDATE sample_credits SET credit_approved=1 WHERE capture=? AND discord=?
        AND credit_approved=0 AND changes()=1 RETURNING credit_approved`,
      )
      .bind(id, discord)
    ;[, updated] = await db.batch([accept, publish])
  } else if (from === to) {
    updated = await db
      .prepare(
        `UPDATE sample_credits SET credit_approved=? WHERE capture=? AND credit_approved=?
      AND (?=0 OR discord=?)
      AND EXISTS(SELECT 1 FROM samples WHERE capture=? AND status='accepted') RETURNING credit_approved`,
      )
      .bind(approve, id, was, approve, discord, id)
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
        `UPDATE sample_credits SET credit_approved=0 WHERE capture=? AND changes()=1
       AND EXISTS(SELECT 1 FROM samples WHERE capture=? AND status!='accepted')`,
      )
      .bind(id, id)
    ;[updated] = await db.batch([change, revoke])
  }
  return updated.results.length ? secureResponse({ saved: true }) : secureResponse({}, 409)
}
export async function ownerRoute(request, db, key = ownerPublic, origin = siteOrigin, crops) {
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
  const publishing = ['dev-put-staging', 'dev-put-benchmark', 'dev-put-study'].includes(action)
  const len = publishing ? 0 : Number(request.headers.get('content-length'))
  const size = action === 'passkey-enroll' ? 16384 : 4096
  if (len > size || !request.body) return secureResponse({}, 413)
  try {
    let data = {}
    if (!publishing) {
      const reader = request.body.getReader(),
        bytes = new Uint8Array(size)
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
      data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, n)))
    }
    if (!data || typeof data !== 'object') return secureResponse({}, 400)
    if (action === 'login') return await unlockOwner(db, data, origin, key)
    if (action === 'passkey-options' || action === 'passkey-login') {
      const owner = await sessionDigest('passkey', key)
      if (action === 'passkey-options') {
        const options = await startPasskey(db, owner, origin)
        return secureResponse({ options })
      }
      const proof = await finishPasskey(db, owner, origin, data)
      return proof ? await issueSession(db, key, 'pk:' + crypto.randomUUID(), proof) : denied()
    }
    const authorization = request.headers.get('authorization') || ''
    if (!/^Bearer [a-f0-9-]{72}$/.test(authorization)) return denied()
    const digest = await sessionDigest(authorization.slice(7), key)
    const active = await db
      .prepare('SELECT nonce FROM owner_sessions WHERE digest=? AND expires>unixepoch()')
      .bind(digest)
      .first()
    if (!active) return denied()
    if (publishing)
      return await artifact(db, action.slice('dev-put-'.length), request, secureResponse)
    if (action.startsWith('dev-')) return await artifact(db, action.slice(4), null, secureResponse)
    if (action === 'lock') {
      await db.prepare('UPDATE owner_sessions SET digest=NULL WHERE digest=?').bind(digest).all()
      return secureResponse({ locked: true })
    }

    if (action === 'private-report') {
      // An owner-only numerical report. It never joins the moderation queue,
      // acceptance totals, public credits or the model's community dataset.
      const row = await db.prepare("SELECT report FROM owner_lab_reports WHERE id='latest'").first()
      if (!row) return secureResponse({ report: null })
      const data = JSON.parse(row.report)
      if (data.format !== 'iom-tools/field-1') return secureResponse({}, 422)
      const { profile, windows } = contribution(data.profile, data.windows)
      return secureResponse({
        report: {
          format: data.format,
          reconstructed: data.reconstructed === true,
          profile,
          windows,
        },
      })
    }
    if (action.startsWith('passkey-')) {
      if (active.nonce.startsWith('pk:')) return denied()
      const owner = await sessionDigest('passkey', key)
      await setupPasskeys(db)
      if (action === 'passkey-status')
        return secureResponse({ enrolled: !!(await registered(db, owner)) })
      if (action === 'passkey-create') {
        const options = await startPasskey(db, owner, origin, digest)
        return options ? secureResponse({ options }) : secureResponse({}, 409)
      }
      if (action === 'passkey-enroll') {
        const result = await finishPasskey(db, owner, origin, data, digest)
        return result ? secureResponse(result) : secureResponse({}, 400)
      }
      if (action === 'passkey-remove') {
        await revokePasskey(db, owner)
        return secureResponse({ removed: true })
      }
    }
    if (['crop-list', 'crop-read', 'crop-reviewed'].includes(action))
      return secureResponse(await privateTiles(db, crops, action, data.id))
    if (action === 'corrections') {
      if (!Number.isSafeInteger(data.cursor) || data.cursor < 0) return secureResponse({}, 400)
      return secureResponse(await withCommunity(db, () => privateCorrections(db, data.cursor)))
    }
    if (action === 'ratings')
      return secureResponse({ rows: await withCommunity(db, () => ratingSummary(db)) })
    if (!Object.hasOwn(reviewStates, data.kind)) return secureResponse({}, 400)
    if (action === 'list')
      return await withCommunity(db, () => ownerList(db, data.kind, data.cursor))
    if (action === 'review')
      return await withCommunity(db, () => moderateOwner(db, data.kind, data))
    return secureResponse({}, 404)
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof TypeError) return secureResponse({}, 400)
    if (
      action === 'private-report' &&
      /no such table: (?:main\.)?owner_lab_reports/i.test(e.message)
    )
      return secureResponse({ report: null })
    if (/no such table: (?:main\.)?owner_(passkeys|challenges)/i.test(e.message))
      return action === 'passkey-options' ? secureResponse({ options: null }) : denied()
    if (/no such table: (?:main\.)?owner_sessions/i.test(e.message)) return denied()
    return secureResponse({}, 503)
  }
}
