import { offerCrops,rowTile } from './crop-ui.js'
import { imageTarget } from './paste.js'
import { pixels } from './pilot-read.js'
import { rowChoices, upgradeRows, combineRows, mergeScans, scanScope, listEvidence, hiddenLevels, clearHidden, applyHidden } from './upgrade-reader.js'
import { upgrades, blockIDs, ores } from './tables.js'
import { upCap } from './player.js'
import { readings } from './infer.js'
import { cleanCorrections } from './corrections.js'

export const extrasMarkup = `<div class="scan-extras">
  <div><b>Upgrade screenshots</b> <small>Optional</small></div>
  <button type="button" class="outlined" id="addRows">+ Add images</button>
  <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden id="rowFiles">
  <button type="button" class="quiet" data-paste-image>Paste screenshot</button>
  <div id="extraStatus" role="status" class="sub"></div></div>`

function summary(p, shots, levels, skipped = 0, unread = 0) {
  const ids = Object.keys(levels)
  const max = ids.filter((id) => levels[id] === upCap(p, id)).length
  return [
    shots + (shots === 1 ? ' screenshot' : ' screenshots'),
    ids.length + (ids.length === 1 ? ' upgrade' : ' upgrades'),
    max && max + ' maxed',
    skipped && skipped + ' skipped',
    unread && unread + ' unread images',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function extraScans(form, p, info, modal, done) {
  const $ = (id) => form.querySelector('#' + id)
  const status = $('extraStatus'),
    add = $('addRows')
  const last = info.coverage || { shots: 0, skipped: 0, unread: 0 }
  if (last.shots) {
    add.textContent = '+ Add more'
    const count = Object.keys(last.applied || {}).length
    status.textContent = summary(p, last.shots, info.rows, last.skipped, last.unread) +
      (count ? ' · ' + count + ' hidden at max' : '')
  }
  add.onclick = () => $('rowFiles').click()
  $('rowFiles').onchange = (e) => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    consume(files)
  }
  imageTarget(add, 'Upgrades', consume)
  async function consume(files) {
    if (!files.length || add.disabled) return
    if (files.length > 16) {
      status.textContent = 'Choose up to 16 screenshots per batch.'
      return
    }
    const controls = Array.from(
      form.querySelectorAll('input:enabled,button:enabled,select:enabled,textarea:enabled'),
    )
    controls.forEach((el) => (el.disabled = true))
    const previous = status.textContent
    const samples = []
    let unread = last.unread
    let gap = !!last.gap, whole = false
    try {
      for (const [index, file] of files.entries()) {
        status.textContent = 'Reading on this device · ' + (index + 1) + ' / ' + files.length
        let data
        try {
          data = await pixels(file)
        } catch {
          unread++
          continue
        }
        if (!add.isConnected) return
        const rows = upgradeRows(data, p)
        if (!rows.length) unread++
        const evidence = listEvidence(data, rows, p)
        gap ||= evidence.gap
        whole = files.length === 1 && !last.shots && evidence.whole
        for (const row of rows) {
          const preview = document.createElement('canvas')
          const y = Math.max(0, row.y - 10)
          preview.width = 709
          preview.height = Math.min(data.length / (709 * 4) - y, 118)
          const image = new ImageData(data.slice(y * 709 * 4, (y + preview.height) * 709 * 4), 709)
          preview.getContext('2d').putImageData(image, 0, 0)
          const shot = last.shots + index + 1
          preview.setAttribute(
            'aria-label',
            'Screenshot ' +
              shot +
              ' · ' +
              (row.maxButton ? 'Possible MAX' : row.level + ' of ' + row.cap),
          )
          samples.push({ ...row, preview, shot, original: row.level, originalId: row.id })
        }
      }
      if (!samples.length)
        throw Error('No upgrade rows read. Check the screenshots, highest stage and Ascension.')
      status.textContent = previous
      review(samples, last.shots + files.length, unread, gap, whole)
    } catch (err) {
      status.textContent = err.message
    } finally {
      controls.forEach((el) => (el.disabled = false))
    }
  }
  function review(samples, shots, unread, gap, whole) {
    const previous = Object.entries(info.rows).map(([k, level]) => ({
      id: +k,
      level,
      cap: upCap(p, k),
    }))
    const rows = mergeScans([...previous, ...samples])
    modal(
      'Check upgrades',
      `<div id="rowStatus" role="status"></div>
      <div id="rowList"></div>
      <div class="max-cover">
        <p id="maxHint" class="sub" role="status"></p>
        <details id="hiddenPreview" hidden><summary></summary><div></div></details>
        <button type="button" class="primary full" id="takeFull" hidden></button>
        <button type="button" class="outlined full" id="takeTop" hidden></button>
        <button type="button" class="primary full" id="takeRows">Use visible rows only</button>
      </div>`,
    )
    const box = document.getElementById('rowList'),
      button = document.getElementById('takeRows'),
      full = document.getElementById('takeFull'),
      top = document.getElementById('takeTop'),
      preview = document.getElementById('hiddenPreview'),
      hint = document.getElementById('maxHint')
    const msg = document.getElementById('rowStatus')
    const offer=offerCrops(button)
    function coverage(skipped, mode) {
      return { shots, skipped, unread, gap, scope: scanScope(p),
        hidden: mode !== 'visible', complete: mode === 'full', top: mode === 'top' }
    }
    function options(known, skipped) {
      const all = hiddenLevels(p, known, coverage(skipped, 'full'))
      const gems = hiddenLevels(p, known, coverage(skipped, 'top'))
      const n = Object.keys(all).length, g = Object.keys(gems).length
      const visible = Object.keys(known).length
      full.hidden = preview.hidden = !n
      top.hidden = !g || g === n
      const suggested = n && whole && rows.every(r=>r.id === r.originalId && r.level === r.original)
      full.className = (suggested ? 'primary' : 'outlined') + ' full'
      button.className = (suggested ? 'quiet' : 'primary') + ' full'
      button.textContent = n ? 'Use visible rows only' : 'Use checked levels'
      hint.textContent = n ? (suggested ? 'Full unmaxed list detected' : 'Maxed upgrades hidden?') :
        gap ? 'Gap between rows. Add a clearer screenshot.' :
        unread || skipped ? 'Skipped or unread rows. Only checked levels will change.' : ''
      if (!n) return
      full.textContent = (suggested ? 'Use ' + visible + ' shown' : 'Full list') + ' + ' + n + ' maxed'
      top.textContent = 'Top only · max ' + g + ' gem ' + (g === 1 ? 'upgrade' : 'upgrades')
      preview.querySelector('summary').textContent = 'Review ' + n + ' hidden ranks' +
        (g ? ' · ' + g + (g === 1 ? ' gem upgrade' : ' gem upgrades') : '')
      const content = preview.querySelector('div')
      content.replaceChildren()
      let changes = 0
      for (const [id, cap] of Object.entries(all)) {
        const row = document.createElement('div')
        const previous = last.applied && id in last.applied ? last.before[id] : p.up[id]
        const changed = previous != null && previous < cap && !p.pending?.includes(+id)
        if (changed) changes++
        row.textContent = upgrades[id][0] + ' · ' + (changed ? previous + ' → ' : '') + cap
        content.append(row)
      }
      if (changes) preview.querySelector('summary').textContent =
        'Review ' + changes + ' changed ' + (changes === 1 ? 'rank' : 'ranks') + ' before filling'
    }
    function check() {
      const unresolved = rows.filter((r) => r.id === null).length
      const skipped = last.skipped + rows.filter((r) => r.id === 0).length
      full.hidden = top.hidden = preview.hidden = true
      hint.textContent = ''
      for (const row of rows) {
        const conflict = !!row.id && rows.some((r) => r.id === row.id && r.level !== row.level)
        row.line.classList.toggle('row-conflict', conflict)
        row.line.classList.toggle('row-max', !!row.id && row.level === upCap(p, row.id))
      }
      offer(rows.filter(row=>row.id && row.preview && (row.id!==row.originalId || row.level!==row.original) && Number.isInteger(row.level) && row.level>=0 && row.level<=upCap(p,row.id)).map(row=>({
        kind:'upgrade',key:String(row.id),before:row.id===row.originalId?row.original:null,after:row.level,pixels:rowTile(row.preview)
      })))
      msg.classList.remove('problem')
      try {
        const known = combineRows(p, rows)
        msg.textContent = summary(p, shots, known, skipped, unread)
        button.disabled = !Object.keys(known).length || !!unresolved
        if (!button.disabled) options(known, skipped)
        if (unresolved) msg.textContent += ' · ' + unresolved + ' to identify or skip'
        return { known, skipped }
      } catch (e) {
        msg.textContent = e.message
        msg.classList.add('problem')
        button.disabled = true
      }
    }
    for (const [i, row] of rows.entries()) {
      const line = document.createElement('div')
      row.line = line
      line.className = 'reader-row'
      const title = document.createElement('small')
      title.textContent = row.shot ? 'Screenshot ' + row.shot : 'Previously checked'
      if (row.maxButton) title.textContent += ' · Check possible MAX'
      const caption = title.textContent
      line.append(title)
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
        max: String(row.cap ?? ''),
        value: String(row.level ?? ''),
        disabled: !!row.maxButton,
      })
      const limit = document.createElement('span')
      limit.textContent = row.cap ? '/ ' + row.cap : 'MAX?'
      field.setAttribute('aria-label', 'Level row ' + (i + 1))
      pick.onchange = () => {
        row.id = pick.value === '' ? null : +pick.value
        if (row.maxButton) {
          field.disabled = !row.id
          row.level = row.id ? upCap(p, row.id) : null
          field.value = field.max = String(row.level ?? '')
          limit.textContent = row.id ? '/ ' + row.level : 'MAX?'
        }
        check()
      }
      const name = () => {
        title.textContent = caption + (row.id ? ' · ' + upgrades[row.id][0] : '')
      }
      name()
      pick.addEventListener('change', name)
      field.oninput = () => {
        row.level = field.valueAsNumber
        check()
      }
      line.append(pick, field, limit)
      box.append(line)
    }
    check()
    button.onclick = () => take('visible')
    full.onclick = () => take('full')
    top.onclick = () => take('top')
    function take(mode) {
      const result = check()
      if (!result || button.disabled) return
      if ((mode === 'full' && full.hidden) || (mode === 'top' && top.hidden)) return
      const { known: confirmed, skipped } = result
      clearHidden(p, info)
      const original = {}
      for (const row of rows)
        if (row.id && row.id === row.originalId) original[row.id] = row.original
      for (const k of Object.keys(info.rows))
        if (!(k in confirmed)) {
          if (info.before[k] === undefined) delete p.up[k]
          else p.up[k] = info.before[k]
          delete info.originalRows[k]
        }
      for (const k of Object.keys(confirmed)) if (!(k in info.rows)) info.before[k] = p.up[k]
      info.rows = confirmed
      info.coverage = coverage(skipped, mode)
      applyHidden(p, info)
      info.originalRows = { ...info.originalRows, ...original }
      Object.assign(p.up, confirmed)
      if (p.pending) p.pending = p.pending.filter((k) => !(k in confirmed))
      button.closest('dialog').close()
      done()
    }
  }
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
      ', highest stage ' +
      p.record +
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
          record: p.record,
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
