import { toolkitVersion } from './community-rules.js'

// Separate namespace with storage-native expiry. The SQL ledger contains
// only random references and deadlines. It also gates reads after review.
const seconds = 72 * 3600
const tag = (id) => 'crop/' + id
const ready = async (db, now) => {
  await db.batch([
    db.prepare(
      'CREATE TABLE IF NOT EXISTS crop_queue(id TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL)',
    ),
    db.prepare('DELETE FROM crop_queue WHERE expires<=?').bind(now),
  ])
}
export async function storeTile(db, kv, tile, now = Math.floor(Date.now() / 1000)) {
  const id = crypto.randomUUID(),
    expires = now + seconds
  await ready(db, now)
  const [admitted] = await db.batch([
    db
      .prepare(
        "INSERT INTO crop_queue SELECT ?,?,?,'pending' WHERE (SELECT count(*) FROM crop_queue WHERE created>?)<12 AND (SELECT count(*) FROM crop_queue)<1000 RETURNING id",
      )
      .bind(id, now, expires, now - 60),
  ])
  if (!admitted.results.length) return false
  await kv.put(tag(id), JSON.stringify({ ...tile, version: toolkitVersion, expires }), {
    expiration: expires,
  })
  await db.batch([db.prepare("UPDATE crop_queue SET state='ready' WHERE id=?").bind(id)])
  return true
}

export async function privateTiles(db, kv, action, id, now = Math.floor(Date.now() / 1000)) {
  if (!kv) return { available: false, rows: [] }
  await ready(db, now)
  if (action === 'crop-list') {
    const { results } = await db
      .prepare(
        "SELECT id,expires,state FROM crop_queue WHERE state IN ('ready','deleting') ORDER BY created LIMIT 100",
      )
      .all()
    return { available: true, rows: results }
  }
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return {}
  if (action === 'crop-reviewed') {
    const [locked] = await db.batch([
      db
        .prepare(
          "UPDATE crop_queue SET state='deleting' WHERE id=? AND state IN ('ready','deleting') RETURNING id",
        )
        .bind(id),
    ])
    if (locked.results.length) {
      await kv.delete(tag(id))
      await db.batch([db.prepare("UPDATE crop_queue SET state='removed' WHERE id=?").bind(id)])
    }
    return { deleted: true }
  }
  const current = () =>
    db
      .prepare("SELECT expires FROM crop_queue WHERE id=? AND state='ready' AND expires>?")
      .bind(id, now)
      .first()
  if (action !== 'crop-read' || !(await current())) return {}
  const tile = await kv.get(tag(id), 'json')
  return tile?.expires > now && (await current()) ? { tile } : {}
}
