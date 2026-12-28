import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDatabase} from './local-db.js'
import {sample} from './pilot-data.js'
import {contribution} from './submission.js'
test('standalone Pages worker handles submissions and falls back to static assets', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'iom-beta-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['release.mjs',dir+'/build'])
  const src=readFileSync(dir+'/build/_worker.js')
  const {default:worker}=await import('data:text/javascript;base64,'+src.toString('base64'))
  const env={...openDatabase(), ASSETS:{fetch:()=>new Response('assets')}}
  const origin='https://test.invalid',url=origin+'/api/samples'
  const entry=sample({before:{bank:'50k',rare:'120'},after:{bank:'30k',rare:'134'}},{},{mode:'rabbit',taps:'none'})
  const request=new Request(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({...contribution({},[entry]),consent:true})})
  assert.equal((await worker.fetch(request,env)).status,202)
  assert.equal((await (await worker.fetch(new Request(url),env)).json()).pending,1)
  const sendNote = new Request(origin+'/api/feedback', {method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({
      format:'iom-feedback/1',consent:true,kind:'bug',area:'Planner',id:crypto.randomUUID(),
      message:'Test the release bundle',discord:'test_handle',publish:true,
    })})
  assert.equal((await worker.fetch(sendNote,env)).status,202)
  const names = async()=> (await worker.fetch(new Request(origin+'/api/credits'),env)).json()
  assert.deepEqual(await names(),{credits:[]})
  env.sql.exec("UPDATE feedback SET status='reviewed', credit_approved=1")
  assert.deepEqual(await names(),{credits:[{category:'bugs',discord:'test_handle'}]})
  assert.equal((await worker.fetch(new Request(origin+'/api/feedback'),env)).status,405)
  assert.equal(await (await worker.fetch(new Request(origin),env)).text(),'assets')
})
