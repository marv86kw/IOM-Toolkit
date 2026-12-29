import { changelogPage } from './changelog.mjs'
// Local QA only. No remote database, all test data expires on process exit.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { onRequest } from './samples.js'
import { ownerRoute } from './owner-api.js'
import { openDatabase } from './local-db.js'
const env=openDatabase()
const port=Number(process.argv[2] || 4176)
const origin='http://127.0.0.1:'+port
const types={webp:'image/webp',html:'text/html',js:'text/javascript',css:'text/css',txt:'text/plain',svg:'image/svg+xml'}
const policies=Object.fromEntries((await readFile('_headers','utf8')).trim().split('\n').slice(1).map(s=>[s.trim().split(':')[0],s.slice(s.indexOf(':')+1).trim()]))
createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,origin).pathname
    if(path.startsWith('/api/')) {
      const opts={method:req.method,headers:req.headers}
      if(req.method==='POST'){opts.duplex='half';opts.body=req}
      const request=new Request(origin+path,opts)
      const r=path.startsWith('/api/admin/') ? await ownerRoute(request,env.DB,undefined,origin) : await onRequest({env,request})
      res.writeHead(r.status,Object.fromEntries(r.headers))
      return res.end(Buffer.from(await r.arrayBuffer()))
    }
    const file=path==='/changelog'?'changelog.html':path==='/'?'index.html':path==='/admin'?'admin.html':path==='/pilot'?'pilot.html':path==='/thanks'?'thanks.html':path.slice(1)
    if(!/^[a-zA-Z0-9-]+\.(html|js|css|svg|txt|webp)$/.test(file)) throw Error()
    const data=file==='changelog.html'?changelogPage():await readFile('./'+file)
    res.writeHead(200,{...policies,'Content-Type':types[file.split('.')[1]]+'; charset=utf-8'})
    res.end(data)
  }catch {res.writeHead(404);res.end('Unavailable')}
}).listen(port,'127.0.0.1',()=>console.log('Local test at',origin))
