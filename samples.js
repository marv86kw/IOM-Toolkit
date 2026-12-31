import { cleanTile } from './crop-rules.js'
import { storeTile } from './crop-store.js'
import { devFrame } from './dev-store.js'
import { cleanCorrections } from './corrections.js'
import { ownerRoute } from './owner-api.js'
import { contribution } from './submission.js'
import { cleanFeedback, publicCredit, cleanRating } from './community-rules.js'
import {
  listCredits,
  recordCorrections,
  recordFeedback,
  recordSamples,
  recordRating,
  withCommunity,
} from './community-db.js'

const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
const unavailable = () => reply({ error: 'Collection unavailable. Try again later.' }, 503)

export async function onRequest({ request, env }) {
  const url = new URL(request.url)
  const path = url.pathname
  if(path==='/api/dev-frame' && request.method==='GET')return devFrame(url.origin)
  if (path.startsWith('/api/admin/')) return ownerRoute(request, env.DB, undefined, undefined, env.DEBUG_CROPS)
  const crop = path === '/api/debug-crop'
  if (crop && request.method === 'GET') return reply({ available: Boolean(env.DB && env.DEBUG_CROPS) })
  const feedback = path === '/api/feedback'
  const correction = path === '/api/import-corrections'
  const rating = path === '/api/import-rating'
  const credits = path === '/api/credits'
  if (!crop && !correction && !credits && !feedback && !rating && path !== '/api/samples') return reply({}, 404)
  if (((crop || feedback || rating || correction) && request.method !== 'POST') || (credits && request.method !== 'GET'))
    return reply({}, 405)
  const db = env.DB
  if (!db || (crop && !env.DEBUG_CROPS)) return unavailable()
  if (request.method === 'GET') {
    try {
      if (credits) return reply({ credits: await withCommunity(db, () => listCredits(db)) })
      const counts = await db
        .prepare('SELECT pending, accepted, excluded FROM totals WHERE singleton=1')
        .first()
      return counts ? reply(counts) : unavailable()
    } catch {
      return unavailable()
    }
  }
  if (request.method !== 'POST') return reply({}, 405)
  if (request.headers.get('origin') !== url.origin) return reply({}, 403)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 415)
  const limit = crop ? 86016 : rating ? 1024 : feedback ? 6144 : 32768
  if (+request.headers.get('content-length') > limit) return reply({}, 413)
  let payload, credit
  try {
    const reader = request.body.getReader(),
      decoder = new TextDecoder('utf-8', { fatal: true })
    let text = '',
      size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) {
        await reader.cancel()
        return reply({}, 413)
      }
      text += decoder.decode(value, { stream: true })
    }
    const data = JSON.parse(text + decoder.decode())
    if (data.consent !== true) return reply({}, 400)
    if (crop) payload = cleanTile(data)
    else if (correction) payload = cleanCorrections(data)
    else if (rating) {
      if (data.format !== 'iom-rating/1') return reply({}, 400)
      payload = cleanRating(data)
    } else if (feedback) {
      if (data.format !== 'iom-feedback/1') return reply({}, 400)
      payload = cleanFeedback(data)
    } else {
      if (data.format !== 'iom-beta/1') return reply({}, 400)
      payload = contribution(data.profile, data.windows)
      credit = publicCredit(data.credit)
    }
  } catch {
    return reply({ error: 'Check the submission and try again.' }, 400)
  }
  try {
    if (crop) {
      if (!(await storeTile(db, env.DEBUG_CROPS, payload))) return reply({}, 429)
    } else if (feedback || rating || correction) {
      const record = correction ? recordCorrections : rating ? recordRating : recordFeedback
      const saved = await withCommunity(db, () => record(db, payload))
      if (!saved) return reply({ error: 'Please try again in a minute.' }, 429)
    } else if (credit) {
      await withCommunity(db, () => recordSamples(db, payload, credit))
    } else {
      await recordSamples(db, payload, null)
    }
    return reply({ received: true }, 202)
  } catch {
    return unavailable()
  }
}
