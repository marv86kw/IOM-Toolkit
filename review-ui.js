import { pixels, captureFrom } from './pilot-read.js'
import { number } from './pilot-data.js'
import { rowChoices, upgradeRows, combineRows } from './upgrade-reader.js'
import { upgrades, blockIDs, ores } from './tables.js'
import { readings } from './infer.js'
import { cleanCorrections } from './corrections.js'

export const extrasMarkup = `<div class="scan-extras">
  <button type="button" class="quiet" id="addRows">+ Upgrades screenshots</button>
  <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden id="rowFiles">
  <button type="button" class="quiet" id="addSpeed">+ Digsite speed pool</button>
  <input type="file" accept="image/jpeg,image/png,image/webp" hidden id="speedFile">
  </div><div id="extraStatus" role="status" class="sub"></div>`

export function extraScans(form, p, info, modal, done) {
  const $ = (id) => form.querySelector('#' + id)
  const status = $('extraStatus')
  const count = Object.keys(info.rows).length
  status.textContent = [count ? count + ' upgrades checked' : '', info.speed || '']
    .filter(Boolean)
    .join(' · ')
  const load = (button, input, read) => {
    $(button).onclick = () => $(input).click()
    $(input).onchange = async (e) => {
      const files = Array.from(e.target.files)
      e.target.value = ''
      if (!files.length) return
      const controls = Array.from(
        form.querySelectorAll('input:enabled,button:enabled,select:enabled,textarea:enabled'),
      )
      controls.forEach((el) => (el.disabled = true))
      status.textContent = 'Reading on this device…'
      try {
        await read(files)
      } catch (err) {
        status.textContent = err.message
      } finally {
        controls.forEach((el) => (el.disabled = false))
      }
    }
  }
  load('addSpeed', 'speedFile', async ([file]) => {
    const raw = captureFrom(await pixels(file)).context?.speedPool
    const amount = number(raw, true)
    if (!amount)
      throw Error('Speed pool unread. Use a full Digsite screenshot or enter it manually.')
    // A live stage, banked seconds and a personal record are different counters.
    p.speed = amount.value
    info.speed = 'Speed pool ' + (amount.step ? '≈ ' : '') + raw + ' · check value'
    done()
  })
  load('addRows', 'rowFiles', async (files) => {
    if (files.length > 16) throw Error('Choose up to 16 screenshots per batch.')
    const samples = []
    let unread = 0
    for (const [index, file] of files.entries()) {
      const data = await pixels(file)
      const rows = upgradeRows(data, p)
      if (!rows.length) unread++
      for (const row of rows) {
        const preview = document.createElement('canvas')
        const y = Math.max(0, row.y - 10)
        preview.width = 709
        preview.height = Math.min(data.length / (709 * 4) - y, 118)
        const image = new ImageData(data.slice(y * 709 * 4, (y + preview.height) * 709 * 4), 709)
        preview.getContext('2d').putImageData(image, 0, 0)
        preview.setAttribute(
          'aria-label',
          'Screenshot ' + (index + 1) + ' · ' + row.level + ' of ' + row.cap,
        )
        samples.push({ ...row, preview, original: row.level, originalId: row.id })
      }
    }
    if (!samples.length)
      throw Error(
        'No complete upgrade rows for this level. Check Arch level and Ascension, or fill manually.',
      )
    status.textContent = count ? count + ' upgrades checked' : ''
    const previous = Object.entries(info.rows).map(([k, level]) => ({
      id: +k,
      level,
      cap: upgrades[k][1],
    }))
    const rows = previous.concat(samples)
    modal(
      'Check upgrades',
      `<p class="sub">Check each visible row. Overlaps count once. Unread rows stay open.</p>
      ${unread ? '<p class="held-stat">' + unread + ' screenshots unread</p>' : ''}
      <div id="rowList"></div><div id="rowStatus" role="status"></div>
      <button type="button" class="primary full" id="takeRows">Use checked levels</button>`,
    )
    const box = document.getElementById('rowList'),
      button = document.getElementById('takeRows')
    const msg = document.getElementById('rowStatus')
    function check() {
      try {
        const known = combineRows(p, rows)
        const n = Object.keys(known).length,
          unknown = rows.filter((r) => !r.id).length
        msg.textContent = n + ' unique upgrades' + (unknown ? ' · ' + unknown + ' skipped' : '')
        button.disabled = !n
        if (rows.some((r) => r.id === null)) {
          msg.textContent += ' · Select or skip unread names'
          button.disabled = true
        }
        return known
      } catch (e) {
        msg.textContent = e.message
        button.disabled = true
      }
    }
    for (const [i, row] of rows.entries()) {
      const line = document.createElement('div')
      line.className = 'reader-row'
      if (row.preview) line.append(row.preview)
      const pick = document.createElement('select')
      pick.setAttribute('aria-label', 'Upgrade row ' + (i + 1))
      pick.add(new Option('Choose upgrade…', ''))
      pick.add(new Option('Skip row', '0'))
      for (const id of rowChoices(p, row.cap))
        pick.add(new Option(upgrades[id][0] + ' · #' + id, id))
      pick.value = row.id || ''
      const field = document.createElement('input')
      Object.assign(field, {
        type: 'number',
        inputMode: 'numeric',
        min: '0',
        max: String(row.cap),
        value: String(row.level),
      })
      field.setAttribute('aria-label', 'Level row ' + (i + 1))
      pick.onchange = () => {
        row.id = pick.value === '' ? null : +pick.value
        check()
      }
      field.oninput = () => {
        row.level = field.valueAsNumber
        check()
      }
      line.append(pick, field, document.createTextNode('/ ' + row.cap))
      box.append(line)
    }
    check()
    button.onclick = () => {
      const confirmed = check()
      if (!confirmed || button.disabled) return
      const original = {}
      for (const row of rows)
        if (row.id && row.id === row.originalId) original[row.id] = row.original
      for (const k of Object.keys(info.rows))
        if (!(k in confirmed)) {
          if (info.before[k] === undefined) delete p.up[k]
          else p.up[k] = info.before[k]
        }
      for (const k of Object.keys(confirmed)) if (!(k in info.rows)) info.before[k] = p.up[k]
      info.rows = confirmed
      info.originalRows = { ...info.originalRows, ...original }
      Object.assign(p.up, confirmed)
      if (p.pending) p.pending = p.pending.filter((k) => !(k in confirmed))
      button.closest('dialog').close()
      done()
    }
  })
}

export function correctionItems(p, scan, readingsNow, info, choices, ignored) {
  const items = []
  function diff(kind, from, to) {
    for (const [key, before] of Object.entries(from || {})) {
      const after = to[key]
      if (Number.isFinite(before) && Number.isFinite(after) && before !== after)
        items.push({ kind, key, before, after })
    }
  }
  const now = { ...readingsNow, level: p.level, record: p.record }
  for (const k of ignored) delete now[k]
  diff('stat', scan, now)
  diff('card', info.originalCards, p.cards)
  diff(
    'upgrade',
    info.originalRows,
    Object.fromEntries(Object.keys(info.rows).map((k) => [k, p.up[k]])),
  )
  for (const [key, options] of Object.entries(choices))
    if (options.includes(p.up[key]))
      items.push({ kind: 'choice', key, choices: options, after: p.up[key] })
  return items
}

export function correctionPanel() {
  let id,
    sent = false,
    sending = false
  return (p, items) => {
    const panel = document.createElement('details')
    if (!items.length) return panel
    panel.className = 'confirm-data'
    panel.innerHTML =
      '<summary>Share checked answers · ' +
      items.length +
      ' · Optional</summary>' +
      '<p class="sub">For future import model training. Only these values, Arch level ' +
      p.level +
      ', Ascension ' +
      p.asc +
      ' and tool version. No screenshots or game JSON.</p>'
    for (const { kind, key, before, after, choices, evidence } of items) {
      const line = document.createElement('div')
      const index = blockIDs.indexOf(key)
      const title =
        kind === 'stat'
          ? readings[key]?.[0] || key
          : kind === 'card'
            ? ores[index % 7] + ' T' + key.slice(-1) + ' grade'
            : upgrades[key][0]
      line.textContent =
        title +
        ' · ' +
        (choices
          ? 'Choices ' + choices.join(' / ')
          : (kind === 'inference' ? 'Inferred ' : 'Read ') + before) +
        ' → ' +
        after
      if (evidence)
        line.textContent +=
          ' · ' +
          Object.entries(evidence)
            .map(([k, v]) => readings[k][0] + ' ' + v + readings[k][1])
            .join(', ')
      panel.append(line)
    }
    const share = document.createElement('button'),
      status = document.createElement('p')
    share.type = 'button'
    share.className = 'outlined'
    share.textContent = sent ? 'Import already shared' : 'Confirm & share for training'
    share.disabled = sent
    status.setAttribute('role', 'status')
    share.onclick = async () => {
      if (sent || sending) return
      sending = share.disabled = true
      status.textContent = 'Sending…'
      try {
        id ??= crypto.randomUUID()
        const data = {
          format: 'iom-corrections/1',
          consent: true,
          id,
          level: p.level,
          asc: p.asc,
          items,
        }
        cleanCorrections(data)
        const res = await fetch('/api/import-corrections', {
          method: 'POST',
          credentials: 'omit',
          redirect: 'error',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          signal: AbortSignal.timeout(10000),
        })
        if (!res.ok || !(await res.json()).received) throw Error()
        sent = true
        status.textContent = 'Thank you. Answers received.'
      } catch {
        share.disabled = false
        status.textContent = 'Answers not sent. You can save your game separately.'
      } finally {
        sending = false
      }
    }
    panel.append(share, status)
    return panel
  }
}
