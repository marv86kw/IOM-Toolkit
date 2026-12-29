// One discoverable platform credential per owner. File authentication is the
// recovery path and the only session allowed to enroll or remove a passkey.
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'

export async function setupPasskeys(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS owner_passkeys(
      owner TEXT PRIMARY KEY, credential TEXT UNIQUE NOT NULL, handle TEXT NOT NULL,
      public_key TEXT NOT NULL, counter INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS owner_challenges(
      challenge TEXT PRIMARY KEY, owner TEXT NOT NULL, purpose TEXT NOT NULL,
      binding TEXT NOT NULL, handle TEXT NOT NULL, expires INTEGER NOT NULL)`),
  ])
}
export async function registered(db, owner) {
  return db.prepare('SELECT * FROM owner_passkeys WHERE owner=?').bind(owner).first()
}

const algorithms = [-7]
export async function startPasskey(db, owner, origin, fileSession = null) {
  const enrolling = !!fileSession
  const saved = await registered(db, owner)
  if (enrolling === !!saved) return null
  const purpose = enrolling ? 'create' : 'get'
  const common = { rpID: new URL(origin).hostname, timeout: 90000 }
  const options = enrolling
    ? await generateRegistrationOptions({
        ...common,
        rpName: 'IOM Tools',
        userName: 'IOM owner',
        userDisplayName: 'Model Lab',
        attestationType: 'none',
        supportedAlgorithmIDs: algorithms,
        authenticatorSelection: {
          userVerification: 'required',
          residentKey: 'required',
          authenticatorAttachment: 'platform',
        },
      })
    : await generateAuthenticationOptions({ ...common, userVerification: 'required' })
  // Bound outstanding requests. Public sign-in requests never displace enrollment.
  const results = await db.batch([
    db.prepare('DELETE FROM owner_challenges WHERE expires<=unixepoch()'),
    db
      .prepare(
        `INSERT INTO owner_challenges(challenge,owner,purpose,binding,handle,expires)
      SELECT ?,?,?,?,?,unixepoch()+120
      WHERE (SELECT count(*) FROM owner_challenges WHERE owner=? AND purpose=?)<32
      RETURNING challenge`,
      )
      .bind(
        options.challenge,
        owner,
        purpose,
        fileSession ?? saved.credential,
        enrolling ? options.user.id : saved.handle,
        owner,
        purpose,
      ),
  ])
  return results[1].results.length ? options : null
}

// Consume once, including cancelled/invalid proofs. The server supplies every
// verification parameter. Never accept an RP ID, origin or public key override.
export async function finishPasskey(db, owner, origin, data, fileSession = null) {
  const { challenge, response } = data
  const enrolling = !!fileSession
  if (
    typeof challenge !== 'string' ||
    !response?.response ||
    response.id !== response.rawId ||
    typeof response.id !== 'string' ||
    !response.id
  )
    return null
  const {
    results: [pending],
  } = await db
    .prepare(
      `DELETE FROM owner_challenges
    WHERE challenge=? AND owner=? AND purpose=? AND binding=? AND expires>unixepoch()
    RETURNING handle`,
    )
    .bind(challenge, owner, enrolling ? 'create' : 'get', fileSession ?? response.id)
    .all()
  if (!pending) return null
  const expected = {
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    requireUserVerification: true,
  }
  if (enrolling) {
    const result = await verifyRegistrationResponse({
      ...expected,
      supportedAlgorithmIDs: algorithms,
    }).catch(() => null)
    const info = result?.registrationInfo
    if (!result?.verified || !info?.userVerified || info.credential.id !== response.id) return null
    const cred = info.credential
    const { results } = await db
      .prepare(
        `INSERT OR IGNORE INTO owner_passkeys
      (owner,credential,handle,public_key,counter) SELECT ?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM owner_sessions WHERE digest=? AND expires>unixepoch() AND nonce NOT LIKE 'pk:%')
      RETURNING credential`,
      )
      .bind(
        owner,
        cred.id,
        pending.handle,
        isoBase64URL.fromBuffer(cred.publicKey),
        cred.counter,
        fileSession,
      )
      .all()
    return results.length ? { enrolled: true } : null
  }
  const saved = await registered(db, owner)
  if (
    !saved ||
    response.id !== saved.credential ||
    pending.handle !== saved.handle ||
    response.response.userHandle !== saved.handle
  )
    return null
  const result = await verifyAuthenticationResponse({
    ...expected,
    credential: {
      id: saved.credential,
      publicKey: isoBase64URL.toBuffer(saved.public_key),
      counter: saved.counter,
    },
  }).catch(() => null)
  if (!result?.verified || !result.authenticationInfo.userVerified) return null
  return {
    id: saved.credential,
    handle: saved.handle,
    previous: saved.counter,
    counter: result.authenticationInfo.newCounter,
  }
}

export async function revokePasskey(db, owner) {
  await db.batch([
    db.prepare('DELETE FROM owner_passkeys WHERE owner=?').bind(owner),
    db.prepare('DELETE FROM owner_challenges WHERE owner=?').bind(owner),
    db.prepare("UPDATE owner_sessions SET digest=NULL WHERE nonce LIKE 'pk:%'"),
  ])
}
