import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
export function openDatabase(){
  const sql=new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
  const DB={
    prepare(query){
      const statement=sql.prepare(query)
      return {first:()=>statement.get(),bind:(...values)=>()=>statement.run(...values)}
    },
    batch(inserts){
      sql.exec('BEGIN')
      try{
        const results=inserts.map(s=>s())
        sql.exec('COMMIT')
        return results
      }catch(e){
        sql.exec('ROLLBACK')
        throw e
      }
    }
  }
  return {sql,DB}
}
