import { windowKey } from './submission.js'
// Server only. Two additive, repeatable table definitions for existing beta databases.
// The normal samples table and its aggregate counters are unchanged.
const communitySchema = [
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    kind TEXT NOT NULL CHECK(kind IN ('bug','feedback','idea')),
    area TEXT NOT NULL,
    message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 800),
    discord TEXT,
    public_opt_in INTEGER NOT NULL CHECK(public_opt_in IN (0,1)),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','closed','excluded')),
    credit_approved INTEGER NOT NULL DEFAULT 0 CHECK(credit_approved IN (0,1)),
    CHECK(public_opt_in = 0 OR discord IS NOT NULL)
  )`,
  `CREATE TABLE IF NOT EXISTS sample_credits (
    capture TEXT PRIMARY KEY REFERENCES samples(capture) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    discord TEXT NOT NULL,
    credit_approved INTEGER NOT NULL DEFAULT 0 CHECK(credit_approved IN (0,1))
  )`,
  'CREATE INDEX IF NOT EXISTS feedback_time ON feedback(submitted_at)',
]

// Only try the migration on a missing community table. Reuse it across Worker instances.
export async function withCommunity(db, execute) {
  try {
    return await execute()
  } catch (error) {
    if (!/no such table: (?:main\.)?(feedback|sample_credits)\b/i.test(error.message)) throw error
    await db.batch(communitySchema.map((sql) => db.prepare(sql)))
    return execute()
  }
}

export async function listCredits(db) {
  const { results } = await db
    .prepare(
      `
    SELECT CASE kind WHEN 'bug' THEN 'bugs' ELSE 'ideas' END AS category, discord
    FROM feedback WHERE public_opt_in=1 AND credit_approved=1 AND discord IS NOT NULL
      AND status IN ('reviewed','closed')
    UNION
    SELECT 'data', c.discord FROM sample_credits c JOIN samples s ON c.capture=s.capture
      WHERE s.status='accepted' AND c.credit_approved=1
    ORDER BY category, discord
  `,
    )
    .all()
  return results
}

export async function recordFeedback(db, f) {
  // An uncertain network receipt can be retried with the same ID. Limit the public inbox
  // to 30 new notes per minute across the site, without collecting network identifiers.
  const entry = db
    .prepare(
      `INSERT INTO feedback(id,kind,area,message,discord,public_opt_in)
    SELECT ?,?,?,?,?,? WHERE
      (SELECT count(*) FROM feedback WHERE submitted_at >= datetime('now','-60 seconds')) < 30
    ON CONFLICT(id) DO NOTHING`,
    )
    .bind(f.id, f.kind, f.area, f.message, f.discord, Number(f.publish))
  const receipt = db.prepare('SELECT 1 AS saved FROM feedback WHERE id=?').bind(f.id)
  const [, result] = await db.batch([entry, receipt])
  return result.results.length > 0
}

export async function recordSamples(db, payload, credit) {
  const statements = []
  for (const win of payload.windows) {
    const key = windowKey(win)
    // A repeated submission must never attribute somebody else's sample. Only claim
    // a new capture in the same transaction that creates it. FK checked at commit.
    if (credit)
      statements.push(
        db
          .prepare(
            `INSERT INTO sample_credits(capture, discord)
      SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM samples WHERE capture=?)`,
          )
          .bind(key, credit.discord, key),
      )
    statements.push(
      db
        .prepare('INSERT INTO samples (capture,submission) VALUES (?,?) ON CONFLICT(capture) DO NOTHING')
        .bind(key, JSON.stringify({ ...payload, windows: [win] })),
    )
  }
  await db.batch(statements)
}
