// Only the owner can read these artifacts. Explicit pins prevent even a
// compromised browser session from replacing the preview with arbitrary HTML.
import { devPins } from './dev-pins.js'
export async function artifact(db, name, request, respond) {
  if (!Object.hasOwn(devPins, name)) return respond({}, 404)
  const pin = devPins[name]
  if (request) {
    if (+request.headers.get('content-length') > 950000 || !request.body) return respond({}, 413)
    const reader = request.body.getReader(),
      bytes = new Uint8Array(950000)
    let n = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (n + value.length > bytes.length) {
        await reader.cancel()
        return respond({}, 413)
      }
      bytes.set(value, n)
      n += value.length
    }
    const { payload } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, n)))
    if (typeof payload !== 'string' || !/^[a-zA-Z0-9+/]+={0,2}$/.test(payload))
      return respond({}, 400)
    const sha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
    if (btoa(String.fromCharCode(...new Uint8Array(sha))) !== pin) return respond({}, 422)
    await db
      .prepare(
        'CREATE TABLE IF NOT EXISTS owner_dev_artifacts (name TEXT PRIMARY KEY, pin TEXT NOT NULL, payload TEXT NOT NULL)',
      )
      .all()
    await db
      .prepare('INSERT OR REPLACE INTO owner_dev_artifacts (name,pin,payload) VALUES (?,?,?)')
      .bind(name, pin, payload)
      .all()
    return respond({ saved: true })
  }
  try {
    const row = await db
      .prepare('SELECT payload FROM owner_dev_artifacts WHERE name=? AND pin=?')
      .bind(name, pin)
      .first()
    return row ? respond(row) : respond({}, 404)
  } catch (e) {
    if (/no such table: (?:main\.)?owner_dev_artifacts/.test(e.message)) return respond({}, 404)
    throw e
  }
}

// An empty frame with an opaque origin. It only receives the verified preview,
// never the session token or the parent page's records. All networking is off.
export function devFrame(origin) {
  const shell = `<!doctype html><meta charset=utf-8><script>
    function start(e){
      if(e.source!==parent || e.origin!==${JSON.stringify(origin)} || typeof e.data?.preview!=='string')return;
      removeEventListener('message',start);
      document.open();document.write(e.data.preview);document.close()
    }
    addEventListener('message',start)
  </script>`
  return new Response(shell, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "sandbox allow-scripts allow-forms allow-downloads; default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-ancestors 'self'; form-action 'none'; base-uri 'none'",
    },
  })
}
