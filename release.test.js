import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDatabase} from './local-db.js'
import {sample} from './pilot-data.js'
import {contribution} from './submission.js'
import {toolkitVersion} from './community-rules.js'
test('standalone Pages worker handles submissions and falls back to static assets', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'iom-beta-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['release.mjs',dir+'/build'])
  for (const [file,asset] of [['index.html','blend.css'],['editor.js','crop-ui.js'],['crop-ui.js','crop-rules.js'],['index.html','dino.css'],['app.js','dino-view.js'],['dino-view.js','dino-worker.js'],['dino-worker.js','dino.js'],['index.html','compare.css'],['app.js','compare.js'],['compare.js','field-check.js'],['compare.js','share-sample.js'],['pilot.js','share-sample.js'],['index.html','app.js'],['changelog.html','patches.css'],['patches/v0.6.0/index.html','patches.js'],['app.js','model-guide.js'],['model-guide.js','scoring.js'],['app.js','worker.js'],['app.js','baselines.js'],['search.js','stage-odds.js'],['projections.js','stage-odds.js'],['plan-view.js','route-view.js'],['planner.js','rotation.js'],['setup.js','import-worker.js'],['import-worker.js','joint.js'],['setup.js','community-rules.js'],['admin.html','admin.css'],['accuracy.js','diagnostics.js'],['diagnostics.js','engine.js'],['experiment.js','engine-061.js'],['replay.js','run-range.js'],['pilot-read.js','game-frame.js'],['scan.js','game-frame.js'],['patches/v0.6.2/index.html','patches.js'],['patches/v0.7.0/index.html','patches.js']])
    assert.ok(readFileSync(dir+'/build/'+file,'utf8').includes(asset+'?v='+toolkitVersion))
  for(const name of ['guide-infernal.webp','guide-chests.webp']) assert.ok(existsSync(dir+'/build/'+name))
  for(const name of ['study.mjs','diagnostics.test.js','BENCHMARK.md']) assert.equal(existsSync(dir+'/build/'+name),false)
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
  const vote = new Request(origin+'/api/import-rating',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'}, body:JSON.stringify({
      format:'iom-rating/1',id:crypto.randomUUID(),consent:true,vote:1,reason:null,
      source:'full',inferred:43,confirmed:8,pending:0,
    })})
  assert.equal((await worker.fetch(vote,env)).status,202)
  const corrections=origin+'/api/import-corrections'
  const label=consent=>new Request(corrections,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({
      format:'iom-corrections/1',id:crypto.randomUUID(),consent,level:6,asc:0,
      items:[{kind:'choice',key:'9',choices:[0,2,4],after:2,evidence:{damage:14}}],
    })})
  assert.equal((await worker.fetch(new Request(corrections),env)).status,405)
  assert.equal((await worker.fetch(label(false),env)).status,400)
  assert.equal((await worker.fetch(label(true),env)).status,202)
  const names = async()=> (await worker.fetch(new Request(origin+'/api/credits'),env)).json()
  assert.deepEqual(await names(),{credits:[]})
  env.sql.exec("UPDATE feedback SET status='reviewed', credit_approved=1")
  assert.deepEqual(await names(),{credits:[{category:'bugs',discord:'test_handle'}]})
  assert.equal((await worker.fetch(new Request(origin+'/api/feedback'),env)).status,405)
  assert.equal(await (await worker.fetch(new Request(origin),env)).text(),'assets')
})

test('The 0.7 Lab bundles the frozen baseline, bounded metrics and portable study', t=>{
  const dir=mkdtempSync(join(tmpdir(),'iom-study-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['release.mjs',dir+'/build'])
  const read=name=>readFileSync(join(dir,'build',name),'utf8')
  const report=read('model-study.html')
  assert.equal(read('model-study.dat'),report)
  assert.ok(read('_headers').includes('/model-study.dat\n  Content-Type: application/octet-stream\n  Content-Disposition: attachment; filename="IOM-v0.7.2.html"'))
  for (const entry of ['dev.html','model-study.html','patches/v0.7.2/index.html'])
    assert.ok(read(entry).includes('/model-study.dat" download="IOM-v0.7.2.html"'))
  assert.equal((report.match(/data:image\/webp;base64,/g)||[]).length,4)
  assert.doesNotMatch(report,/<script|<iframe|\/api\/|<img[^>]*src="\//i)
  assert.match(read('dev.html'),/download="IOM-v0.7.2.html"/)
  assert.match(read('experiment.js'),/engine-062\.js\?v=/)
  assert.match(read('_headers'),/media-src 'self';/)
  const data=JSON.parse(read('model-benchmark.json'))
  for (const set of [data.combined,data.level97]) {
    assert.equal(set.rows.length,6)
    for (const row of set.rows) {
      assert.deepEqual(Object.keys(row).sort(),['divine','model','total','xp'])
      for (const metric of ['xp','total','divine']) assert(report.includes(row[metric].toFixed(2)+'%'))
    }
  }
})
