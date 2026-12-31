import { cleanTile, sizes } from './crop-rules.js'
import { readings } from './infer.js'
import { upgrades, blockIDs, ores } from './tables.js'

// Copy just the normalized tile. A subarray would keep the entire screenshot alive.
export function extractTile(source, x, y, w, h) {
  if (x < 0 || x + w > 709 || y < 0 || y + h > source.length / 2836) return null
  const tile = new Uint8ClampedArray(w * h * 4)
  for (let row = 0; row < h; row++) {
    const start = ((y + row) * 709 + x) * 4
    tile.set(source.subarray(start, start + w * 4), row * w * 4)
  }
  return tile
}
export function rowTile(preview) {
  if (!preview) return null
  const canvas = document.createElement('canvas')
  const [w, h] = sizes.upgrade
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(preview, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}
function pixelsToRgb(tile) {
  let out = ''
  for (let i = 0; i < tile.length; i += 4)
    out += String.fromCharCode(tile[i], tile[i + 1], tile[i + 2])
  return btoa(out)
}
function title({ kind, key, before, after }) {
  let label =
    readings[key]?.[0] || { record: 'Highest stage', level: 'Archaeology level' }[key] || key
  if (kind === 'card') label = ores[blockIDs.indexOf(key) % 7] + ' T' + key.slice(-1)
  if (kind === 'total') label = 'Total Infernal Cards'
  if (kind === 'upgrade') label = upgrades[key][0]
  const format = (v) =>
    v == null
      ? 'Unread'
      : kind === 'card'
        ? ['None', 'Standard', 'Gilded', 'Polychrome', 'Infernal'][v]
        : v
  return label + ' · ' + format(before) + ' → ' + format(after)
}
function image(tile) {
  const el = document.createElement('canvas')
  const [w, h] = sizes[tile.kind]
  el.width = w
  el.height = h
  el.style.cssText =
    'display:block;max-width:100%;height:auto;margin:12px auto;image-rendering:pixelated'
  el.setAttribute('aria-label', title(tile))
  const data = new ImageData(w, h)
  const text = atob(tile.rgb)
  for (let i = 0, j = 0; i < text.length; i += 3, j += 4) {
    data.data[j] = text.charCodeAt(i)
    data.data[j + 1] = text.charCodeAt(i + 1)
    data.data[j + 2] = text.charCodeAt(i + 2)
    data.data[j + 3] = 255
  }
  el.getContext('2d').putImageData(data, 0, 0)
  return el
}

// Offering pictures is separate from submitting numeric answers for training.
let availability
function cropSharingAvailable() {
  // Only ask about availability. No pixels or field values leave this tab here.
  return availability ??= fetch('./api/debug-crop', { credentials: 'omit' })
    .then((r) => r.ok ? r.json() : null)
    .then((v) => v?.available === true)
    .catch(() => false)
}
export function offerCrops(before) {
  const panel = document.createElement('details')
  panel.hidden = true
  panel.className = 'crop-offer'
  before.before(panel)
  const sent = new Set()
  let last
  return (rows) => {
    const changes = rows.filter((x) => x.pixels && Number.isFinite(x.after) && x.before !== x.after)
    const signature = JSON.stringify(
      changes.map(({ kind, key, before, after }) => [kind, key, before, after]),
    )
    if (last === signature) return
    last = signature
    panel.ontoggle = null
    panel.replaceChildren()
    panel.hidden = true
    if (!changes.length) {
      panel.open = false
      return
    }
    cropSharingAvailable().then((ready) => {
      if (ready && signature === last && panel.isConnected) panel.hidden = false
    })
    panel.innerHTML = `<summary>Help fix this reading · Optional</summary>
      <p class="sub">Only this crop, the correction and the tool version go to the maintainer. Deleted on review or after 72 hours. Saving your build sends nothing.</p>
      <select aria-label="Correction to share"></select>
      <div class="crop-caption"></div><div class="crop-preview"></div>
      <label><input type="checkbox"> I agree to share this crop and correction for debugging.</label>
      <button type="button" class="outlined" disabled>Send this crop</button>
      <p role="status"></p>`
    const pick = panel.querySelector('select'),
      check = panel.querySelector('input'),
      button = panel.querySelector('button'),
      status = panel.querySelector('[role=status]'),
      preview = panel.querySelector('.crop-preview')
    for (const [i, row] of changes.entries()) pick.add(new Option(title(row), String(i)))
    pick.hidden = changes.length === 1
    function select() {
      check.checked = false
      button.disabled = true
      status.textContent = ''
      const row = changes[Number(pick.value)]
      const id = row.kind + '/' + row.key
      panel.querySelector('.crop-caption').textContent = title(row)
      if (sent.has(id)) {
        check.disabled = true
        preview.replaceChildren()
        status.textContent = 'Already sent.'
        return
      }
      check.disabled = false
      const data = {
        format: 'iom-crop/1',
        kind: row.kind,
        key: row.key,
        before: row.before ?? null,
        after: row.after,
        rgb: pixelsToRgb(row.pixels),
      }
      preview.replaceChildren(image(data))
      if (location.protocol === 'file:') {
        check.disabled = true
        status.textContent = 'Sharing is disabled in this offline preview.'
        return
      }
      check.onchange = () => {
        button.disabled = !check.checked
      }
      button.onclick = async () => {
        if (
          !check.checked ||
          check.disabled ||
          button.disabled ||
          !panel.open ||
          !button.isConnected
        )
          return
        check.disabled = pick.disabled = button.disabled = true
        status.textContent = 'Sending…'
        try {
          const payload = { ...data, consent: true }
          cleanTile(payload)
          const r = await fetch('/api/debug-crop', {
            method: 'POST',
            credentials: 'omit',
            redirect: 'error',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15000),
          })
          if (!r.ok || !(await r.json()).received) throw Error()
          sent.add(id)
          preview.replaceChildren()
          status.textContent = 'Sent for private review.'
        } catch {
          check.disabled = false
          status.textContent = 'Could not confirm delivery. You can still save your build.'
        } finally {
          pick.disabled = check.checked = false
          button.disabled = true
        }
      }
    }
    pick.onchange = select
    panel.ontoggle = () => {
      if (!panel.open) {
        check.checked = false
        button.disabled = true
      } else if (panel.isConnected) panel.scrollIntoView({ block: 'center' })
    }
    select()
  }
}

export function reviewInbox(parent, api) {
  const panel = document.createElement('details')
  const summary = document.createElement('summary')
  summary.textContent = 'Temporary import crops'
  const box = document.createElement('div')
  panel.append(summary, box)
  parent.append(panel)
  let epoch = 0
  panel.ontoggle = async () => {
    const rev = ++epoch
    box.replaceChildren()
    if (!panel.open) return
    try {
      const list = await api('crop-list', {})
      if (rev !== epoch || !panel.isConnected) return
      box.textContent = !list.available
        ? 'Crop collection is off.'
        : !list.rows.length
          ? 'No crops awaiting review.'
          : 'Open a crop to check the correction. Mark reviewed to delete it.'
      for (const { id, expires, state } of list.rows) {
        const line = document.createElement('div'),
          open = document.createElement('button'),
          done = document.createElement('button'),
          preview = document.createElement('div')
        line.style.cssText = 'padding:10px 0;border-bottom:1px solid #394153'
        open.textContent = 'View · expires ' + new Date(expires * 1000).toLocaleString()
        open.disabled = state === 'deleting'
        done.textContent = state === 'deleting' ? 'Retry deletion' : 'Reviewed · delete'
        done.hidden = state !== 'deleting'
        open.onclick = async () => {
          open.disabled = true
          try {
            const { tile } = await api('crop-read', { id })
            if (!line.isConnected || !panel.open || Date.now() >= expires * 1000) return
            if (!tile) throw Error()
            preview.textContent = title(tile) + ' · ' + tile.version
            preview.append(image(tile))
            done.hidden = false
          } catch {
            preview.textContent = 'Unavailable. Refresh and try again.'
            open.disabled = false
          }
        }
        done.onclick = async () => {
          done.disabled = true
          preview.replaceChildren()
          try {
            if (!(await api('crop-reviewed', { id })).deleted) throw Error()
            line.replaceChildren('Deleted.')
          } catch {
            done.disabled = false
            done.textContent = 'Retry deletion'
          }
        }
        line.append(open, preview, done)
        box.append(line)
        // Timers must never retain the pixels of a detached, locked owner view.
        const weak = new WeakRef(line)
        setTimeout(() => weak.deref()?.remove(), Math.max(0, expires * 1000 - Date.now()))
      }
    } catch {
      box.textContent = 'Crops unavailable. Refresh and try again.'
    }
  }
}
