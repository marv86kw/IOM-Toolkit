import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
export function openDatabase() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const DB = {
    prepare(query, values = []) {
      // Prepare at execution to match D1 batch ordering.
      return {
        first: () => sql.prepare(query).get(...values),
        all: () => ({ results: sql.prepare(query).all(...values) }),
        bind: (...args) => DB.prepare(query, args),
      }
    },
    batch(statements) {
      sql.exec('BEGIN')
      try {
        const results = statements.map((s) => s.all())
        sql.exec('COMMIT')
        return results
      } catch (e) {
        sql.exec('ROLLBACK')
        throw e
      }
    },
  }
  return { sql, DB }
}
