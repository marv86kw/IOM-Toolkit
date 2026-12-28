import test from 'node:test'
import assert from 'node:assert/strict'
import {onRequest} from './samples.js'
import {sample,imported} from './pilot-data.js'
import {blank} from './profile.js'
import {contribution} from './submission.js'
import {openDatabase} from './local-db.js'

const origin='https://test.invalid'
function window1(before='42k',after='20k'){
  return sample({before:{bank:before,com:'300',level:'1'},after:{bank:after,com:'1020',level:'1'}},
    {before:{bank:before},after:{bank:after}},{mode:'rabbit',taps:'none',seconds:null})
}
const backup=imported(JSON.stringify({format:'iom-tools/1',profile:blank()}))
const profile={level:1,asc:0,base:backup}
const report=(windows=[window1()])=>({...contribution(profile,windows),consent:true})
const request=(env,p,site=origin)=>onRequest({request:new Request(origin+'/api/samples',p?{
  method:'POST',headers:{origin:site,'Content-Type':'application/json'},body:JSON.stringify(p)}:{}),env})
test('same capture sent again in a longer batch counts once. Only aggregate totals are public',async()=>{
  const db=openDatabase()
  assert.equal((await request(db,report())).status,202)
  assert.equal((await request(db,report([window1(),window1('20k','2k')]))).status,202)
  assert.deepEqual(await (await request(db)).json(),{pending:2,accepted:0,excluded:0})
  db.sql.exec("UPDATE samples SET status='accepted'")
  assert.deepEqual(await (await request(db)).json(),{pending:0,accepted:2,excluded:0})
  db.sql.exec("UPDATE samples SET status='excluded' WHERE rowid=1")
  assert.deepEqual(await (await request(db)).json(),{pending:0,accepted:1,excluded:1})
  db.sql.exec('DELETE FROM samples')
  assert.deepEqual(await (await request(db)).json(),{pending:0,accepted:0,excluded:0})
})
test('consent, origin, size, durations, numeric-only and database availability',async()=>{
  const db=openDatabase()
  assert.equal((await request(db,{...report(),consent:false})).status,400)
  assert.equal((await request(db,report(),'https://elsewhere.invalid')).status,403)
  assert.equal((await request(db,{...report(),extra:'a'.repeat(40000)})).status,413)
  assert.equal((await request({},report())).status,503)
  assert.equal((await request(db,{...report(),windows:[]})).status,400)
  assert.throws(()=>contribution(profile,[window1('2900','2800')]))
  assert.throws(()=>contribution({level:2},[window1()]))
  assert.throws(()=>contribution({level:1,version:'name'},[window1()]))
  assert.throws(()=>contribution({confirmed:{crit:57}},[window1()]))
  assert.throws(()=>contribution({base:{...backup,stats:['text']}},[window1()]))
  assert.deepEqual(await (await request(db)).json(),{pending:0,accepted:0,excluded:0})
})
test('only known values stored, gains recomputed on receipt, unrelated data omitted',async()=>{
  const db=openDatabase()
  const p=report()
  p.profile.name='Private'
  p.profile.base.bonuses.other='Private'
  p.windows[0].rows.com.delta=123
  p.windows[0].reader.before.name='Private'
  p.windows[0].image='Private'
  p.freeForm='Private'
  assert.equal((await request(db,p)).status,202)
  const row=db.sql.prepare('SELECT submission FROM samples').get()
  assert.equal(row.submission.includes('Private'),false)
  assert.equal(JSON.parse(row.submission).windows[0].rows.com.delta,720)
})
test('stats and cards keep corrected and scanned fields separate',()=>{
  const cards=backup.cards
  const data=contribution({confirmed:{crit:18,other:'Private'},screen:{crit:16},checkedStats:true,
    cards,cardScan:cards,verifiedCards:true},[window1()])
  assert.deepEqual(data.profile.confirmed,{crit:18})
  assert.deepEqual(data.profile.screen,{crit:16})
  assert.deepEqual(data.profile.cards,cards)
})
test('Diggy levels survive reviewed game and backup submissions as numbers only',()=>{
  const spell={diggyUnlocked:1,diggyLevel:10,diggyPotency:5}
  const partial = {kind:'game',bonuses:{diggyUnlocked:1}}
  assert.throws(()=>contribution({...profile,base:partial},[window1()]))
  for(const source of [backup,{kind:'game',bonuses:{}}]){
    const base=structuredClone(source)
    Object.assign(base.bonuses,spell)
    const data=contribution({...profile,base},[window1()])
    for(const [key,value] of Object.entries(spell)) assert.equal(data.profile.base.bonuses[key],value)
    base.bonuses.diggyLevel=1.1
    assert.throws(()=>contribution({...profile,base},[window1()]))
  }
})
