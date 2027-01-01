import { buildPatches, mediaPath } from './patches.mjs'
// Local QA only. No remote database, all test data expires on process exit.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { onRequest } from './samples.js'
import { ownerRoute } from './owner-api.js'
import { openDatabase } from './local-db.js'
const env = openDatabase()
const port = Number(process.argv[2] || 4176)
const origin = 'http://127.0.0.1:' + port
const types = {
  png: 'image/png',
  mp4: 'video/mp4',
  gif: 'image/gif',
  jpg: 'image/jpeg',
  json: 'application/json',
  webp: 'image/webp',
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  txt: 'text/plain',
  svg: 'image/svg+xml',
}
const policies = Object.fromEntries(
  (await readFile('_headers', 'utf8'))
    .trim()
    .split('\n')
    .slice(1)
    .map((s) => [s.trim().split(':')[0], s.slice(s.indexOf(':') + 1).trim()]),
)
createServer(async (req, res) => {
  try {
    const path = new URL(req.url, origin).pathname
    if (path === '/model-study.dat' || path === '/model-study-072.dat') {
      const archived = path === '/model-study-072.dat'
      let doc = await readFile(archived ? 'model-study-072.html' : 'model-study.html','utf8')
      if (archived) for (const id of ['rare-before','rare-after','legendary-before','legendary-after']) {
        const crop = await readFile('patch-' + id + '.webp')
        doc = doc.replaceAll('/patches/images/' + id + '.webp','data:image/webp;base64,' + crop.toString('base64'))
      }
      res.writeHead(200, { ...policies, 'Content-Type':'application/octet-stream',
        'Content-Disposition':`attachment; filename="IOM-${archived ? 'v0.7.2' : 'v0.8.0'}.html"` })
      return res.end(doc)
    }
    if (path.startsWith('/api/')) {
      const opts = { method: req.method, headers: req.headers }
      if (req.method === 'POST') {
        opts.duplex = 'half'
        opts.body = req
      }
      const request = new Request(origin + path, opts)
      const r = path.startsWith('/api/admin/')
        ? await ownerRoute(request, env.DB, undefined, origin)
        : await onRequest({ env, request })
      res.writeHead(r.status, Object.fromEntries(r.headers))
      return res.end(Buffer.from(await r.arrayBuffer()))
    }
    if (
      path === '/changelog' ||
      path === '/changelog.html' ||
      path.startsWith('/patches/') ||
      path === '/patches'
    ) {
      const { pages, media } = buildPatches()
      const route = path.startsWith('/changelog') ? 'changelog.html' : path.slice(1)
      const html = pages.get(route) ?? pages.get(route.replace(/\/$/, '') + '/index.html')
      const image = media.has(route.slice('patches/'.length))
      if (!html && !image) throw Error()
      const type = html && !route.endsWith('.json') ? 'html' : route.split('.').at(-1)
      res.writeHead(200, { ...policies, 'Content-Type': types[type] })
      return res.end(html ?? (await readFile(mediaPath(route.slice('patches/'.length)))))
    }
    const file =
      path === '/'
        ? 'index.html'
        : path === '/admin' || path === '/dev'
          ? 'admin.html'
          : path === '/pilot'
            ? 'pilot.html'
            : path === '/thanks'
              ? 'thanks.html'
              : path === '/model-study-072' ? 'model-study-072.html'
              : path === '/model-study' ? 'model-study.html' : path.slice(1)
    if (file !== 'model-benchmark.json' && !/^[a-zA-Z0-9-]+\.(html|js|css|svg|txt|webp)$/.test(file)) throw Error()
    const data = await readFile('./' + file)
    res.writeHead(200, {
      ...policies,
      'Content-Type': types[file.split('.')[1]] + '; charset=utf-8',
    })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end('Unavailable')
  }
}).listen(port, '127.0.0.1', () => console.log('Local test at', origin))
