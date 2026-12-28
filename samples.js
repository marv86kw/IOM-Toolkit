import { contribution, windowKey } from './submission.js'

const reply = (data, status=200) => Response.json(data, {status, headers:{
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'
}})
const unavailable = () => reply({error:'Collection unavailable. Download your report instead.'},503)

export async function onRequest({request,env}) {
  const db = env.DB
  if (!db) return unavailable()
  if (request.method === 'GET') {
    try {
      const counts = await db.prepare('SELECT pending, accepted, excluded FROM totals WHERE singleton=1').first()
      return counts ? reply(counts) : unavailable()
    } catch { return unavailable() }
  }
  if (request.method !== 'POST') return reply({},405)
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply({},403)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({},415)
  const limit = 32768
  if (+request.headers.get('content-length') > limit) return reply({},413)
  let payload
  try {
    const reader=request.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true})
    let text='', size=0
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      size+=value.length
      if (size > limit) { await reader.cancel(); return reply({},413) }
      text+=decoder.decode(value,{stream:true})
    }
    const data=JSON.parse(text+decoder.decode())
    if (data.consent!==true || data.format!=='iom-beta/1') return reply({},400)
    payload=contribution(data.profile,data.windows)
  } catch {return reply({error:'Check the report and try again.'},400)}
  try {
    const statements=payload.windows.map(win=>db.prepare(
      'INSERT INTO samples (capture,submission) VALUES (?,?) ON CONFLICT(capture) DO NOTHING'
    ).bind(windowKey(win),JSON.stringify({...payload, windows:[win]})))
    await db.batch(statements)
    // Never return an individual sample or indicate whether a given player has submitted.
    return reply({received:true},202)
  } catch {return unavailable()}
}
