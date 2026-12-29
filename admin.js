import { upgrades } from './tables.js'
import { readings } from './infer.js'
import { ratingReasons } from './community-rules.js'
import { labels, measures, imported } from './pilot-data.js'
import { demo } from './profile.js'
import { buildFor, metrics } from './accuracy.js'
const $ = (id) => document.getElementById(id)
const make = (tag, text = '', cls = '') => {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
const div = (cls, ...children) => {
  const node = make('div', '', cls)
  node.append(...children)
  return node
}
const num = (x) =>
  Number.isFinite(x)
    ? x.toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) < 1 ? 3 : 2 })
    : '—'
const percent = (x) => (Number.isFinite(x) ? x.toFixed(1) + '%' : '—')
const tag = (text) => make('span', text, 'chip')
function table(names, rows) {
  const t = make('table'),
    head = t.createTHead().insertRow(),
    body = t.createTBody()
  for (const name of names) head.append(make('th', name))
  for (const values of rows) {
    const tr = body.insertRow()
    for (const value of values) tr.insertCell().textContent = value
  }
  return div('scroll' + (rows.length > 10 ? ' long' : ''), t)
}
let token = '',
  timeout,
  deadLine = 0,
  revision = 0,
  worker,
  tab = 'feedback',
  limit = 24,
  busy = false,
  practice = false
let inbox = { feedback: [], samples: [] }
const ratings = make('section', '', 'import-ratings')
$('queue').prepend(ratings)

function showRatings(rows) {
  ratings.replaceChildren()
  if (!rows) {
    ratings.append(make('p', 'Import ratings unavailable. Refresh to retry.'))
    return
  }
  const n = rows.reduce((sum, r) => sum + r.votes, 0)
  const good = rows.reduce((sum, r) => sum + r.positive, 0)
  const panel = make('details')
  panel.append(
    make(
      'summary',
      n
        ? 'Import ratings · ' +
            good +
            ' up · ' +
            (n - good) +
            ' down · ' +
            percent((100 * good) / n) +
            ' positive'
        : 'Import ratings · No votes yet',
    ),
  )
  const names = { full: 'JSON + both images', partial: 'Stats image', manual: 'Manual' }
  if (n) {
    panel.append(
      table(
        ['Release', 'Input', 'Up', 'Down', 'Positive', 'Inferred', 'Confirmed', 'Pending'],
        rows.map((r) => [
          r.version,
          names[r.source],
          r.positive,
          r.votes - r.positive,
          percent((100 * r.positive) / r.votes),
          r.inferred,
          r.confirmed,
          r.pending,
        ]),
      ),
    )
    const reasons = Object.entries(ratingReasons)
      .map(([key, title]) => [title, rows.reduce((sum, r) => sum + (r[key] || 0), 0)])
      .filter(([, count]) => count)
      .sort((a, b) => b[1] - a[1])
    if (reasons.length)
      panel.append(
        make('p', reasons.map(([title, count]) => title + ' · ' + count).join('   /   ')),
      )
    panel.append(
      make('p', 'Votes reflect player opinion. Upgrade counts cover rated imports only.'),
    )
  } else panel.append(make('p', 'Players can rate their results on the final review screen.'))
  ratings.append(panel)
}
const pages = {
  feedback: 'Feedback',
  samples: 'Test data',
  credits: 'Contributor credits',
  models: 'Model lab',
}
let toast
function notice(s) {
  clearTimeout(toast)
  $('notice').textContent = s
  if (s === 'Saved.') toast = setTimeout(() => notice(''), 2200)
}
async function api(action, obj) {
  const headers = { 'Content-Type': 'application/json' }
  const current = revision
  if (action !== 'login') {
    if (!token || Date.now() >= deadLine) {
      lock()
      throw Error('Session ended. Unlock again.')
    }
    headers.Authorization = 'Bearer ' + token
  }
  const response = await fetch('/api/admin/' + action, {
    method: 'POST',
    headers,
    body: JSON.stringify(obj),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(18000),
  })
  if (current !== revision) throw Error('Session locked.')
  if (response.status === 401) {
    lock()
    throw Error('Check your key and device clock, then unlock again.')
  }
  if (response.status === 409) throw Error('The record changed. Refresh before reviewing it again.')
  if (!response.ok) throw Error('Request failed. Refresh before retrying.')
  return response.json()
}
function lock() {
  const previous = token
  revision++
  clearTimeout(timeout)
  worker?.terminate()
  token = ''
  deadLine = 0
  practice = false
  busy = false
  inbox = { feedback: [], samples: [] }
  $('tools').hidden = $('desk').hidden = true
  $('gate').hidden = false
  for (const id of ['list', 'results', 'version', 'filter']) $(id).replaceChildren()
  ratings.replaceChildren()
  $('key').value = ''
  $('unlock').disabled = false
  $('refresh').disabled = false
  notice('')
  if (previous)
    fetch('/api/admin/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + previous },
      body: '{}',
      credentials: 'omit',
      redirect: 'error',
      keepalive: true,
    }).catch(() => {})
}
$('lock').onclick = lock
window.addEventListener('pagehide', lock)
document.addEventListener('visibilitychange', () => {
  if (token && Date.now() >= deadLine) lock()
})
$('unlock').onclick = () => $('key').click()
$('key').onchange = async () => {
  const file = $('key').files[0]
  $('key').value = ''
  if (!file) return
  $('unlock').disabled = true
  const rev = revision
  try {
    if (location.origin !== 'https://iom-tools.pages.dev' && location.hostname !== '127.0.0.1')
      throw Error('Open the production site.')
    if (file.size > 2048) throw Error('Invalid key file.')
    const owner = JSON.parse(await file.text())
    if (owner.format !== 'iom-owner/1') throw Error('Choose the IOM owner key.')
    const key = await crypto.subtle.importKey(
      'jwk',
      owner.key,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    )
    const nonce = crypto.randomUUID(),
      time = Date.now()
    const message = JSON.stringify(['iom-owner/1', location.origin, nonce, time])
    const proof = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(message),
    )
    if (rev !== revision) return
    const auth = await api('login', {
      nonce,
      time,
      signature: btoa(String.fromCharCode(...new Uint8Array(proof))),
    })
    if (rev !== revision) return
    token = auth.token
    deadLine = time + auth.ttl * 1000
    timeout = setTimeout(lock, deadLine - Date.now())
    $('gate').hidden = true
    $('tools').hidden = false
    tab = 'feedback'
    await load()
  } catch (e) {
    notice(e.name === 'Error' ? e.message : 'Could not open that file. Choose the IOM owner key.')
  } finally {
    $('unlock').disabled = false
  }
}
async function fetchRows(kind) {
  const rows = []
  let cursor = 0
  do {
    const page = await api('list', { kind, cursor })
    for (const row of page.rows) rows.push({ ...row, source: kind })
    if (!page.more) return rows.reverse()
    cursor = rows.at(-1).seq
  } while (token)
  throw Error('Session locked.')
}
function showCorrections(rows) {
  if (!rows) return ratings.append(make('p', 'Corrections unavailable. Refresh to retry.'))
  const panel = make('details'),
    entries = rows.flatMap((r) => r.items.map((item) => ({ ...item, profile: r })))
  const changes = entries.filter((item) => item.kind !== 'choice').length
  panel.append(
    make(
      'summary',
      'Player corrections · ' + changes + ' edits · ' + (entries.length - changes) + ' choices',
    ),
  )
  if (entries.length) {
    panel.append(
      make(
        'p',
        'Player-reported values for review. Choices resolve ambiguity and count separately from edits.',
      ),
    )
    panel.append(
      table(
        ['Release', 'Arch', 'Asc', 'Type', 'Field', 'Read or possible', 'Confirmed'],
        entries
          .reverse()
          .map(({ profile: r, kind, key, choices, before, after }) => [
            r.version,
            r.level,
            r.ascension,
            kind,
            (kind === 'stat' ? readings[key]?.[0] : upgrades[key]?.[0]) || key,
            choices?.join(' / ') ?? before,
            after,
          ]),
      ),
    )
    const button = make('button', 'Export player answers · JSON', 'quiet')
    button.onclick = () => {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ format: 'iom-labels/1', rows })], { type: 'application/json' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = 'iom-player-answers.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    panel.append(button)
  }
  ratings.append(panel)
}
async function correctionRows() {
  const rows = []
  do {
    const part = await api('corrections', { cursor: rows.at(-1)?.seq || 0 })
    rows.push(...part.rows)
    if (!part.more) return rows
  } while (token)
  throw Error('Session locked.')
}
async function load() {
  if (busy) return
  const rev = revision
  busy = true
  $('refresh').disabled = true
  notice('Loading private records…')
  try {
    const [feedback, samples, summary, corrections] = await Promise.all([
      fetchRows('feedback'),
      fetchRows('samples'),
      api('ratings', {}).catch(() => null),
      correctionRows().catch(() => null),
    ])
    if (rev !== revision) return
    inbox = { feedback, samples }
    showRatings(summary?.rows)
    showCorrections(corrections)
    notice('')
    $('desk').hidden = false
    const before = $('version').value
    $('version').replaceChildren(new Option('All versions', ''))
    for (const v of new Set(
      samples
        .filter((r) => r.status === 'accepted')
        .map((r) => r.submission.profile.version || 'Unknown'),
    ))
      $('version').add(new Option(v, v))
    $('version').value = before
    if ($('version').selectedIndex < 0) $('version').selectedIndex = 0
    select(tab, true)
  } catch (e) {
    if (rev === revision) notice(e.message)
  } finally {
    if (rev === revision) {
      busy = false
      $('refresh').disabled = false
    }
  }
}
$('refresh').onclick = load
const eligible = (r) =>
  r.source === 'samples' ? r.status === 'accepted' : ['reviewed', 'closed'].includes(r.status)
const states = {
  feedback: ['pending', 'reviewed', 'closed', 'excluded'],
  samples: ['pending', 'accepted', 'excluded'],
  credits: ['waiting', 'approved', 'needs review'],
}
function records() {
  if (tab !== 'credits') return inbox[tab]
  return [...inbox.feedback, ...inbox.samples]
    .filter((r) => r.consent && r.discord && r.status !== 'excluded')
    .sort((a, b) => b.date.localeCompare(a.date))
}
const label = (r) =>
  tab === 'credits'
    ? !eligible(r)
      ? 'needs review'
      : r.approved
        ? 'approved'
        : 'waiting'
    : r.status
function select(page, preserve = false) {
  worker?.terminate()
  tab = page
  for (const [id, name] of Object.entries(pages)) {
    const count =
      id === 'credits'
        ? [...inbox.feedback, ...inbox.samples].filter(
            (r) => r.consent && !r.approved && eligible(r),
          ).length
        : inbox[id]?.filter((r) => r.status === 'pending').length
    $(id).textContent = (id === 'credits' ? 'Credits' : name) + (count ? ' · ' + count : '')
    $(id).setAttribute('aria-pressed', String(id === tab))
  }
  ratings.hidden = tab !== 'feedback'
  $('lab').hidden = tab !== 'models'
  $('queue').hidden = tab === 'models'
  if (tab === 'models') {
    analyze()
    return
  }
  $('heading').textContent = pages[tab]
  const list = records(),
    old = preserve ? $('filter').value : null
  const options = [...states[tab], 'all']
  $('filter').replaceChildren(
    ...options.map(
      (s) =>
        new Option(
          s[0].toUpperCase() +
            s.slice(1) +
            ' · ' +
            list.filter((r) => s === 'all' || label(r) === s).length,
          s,
        ),
    ),
  )
  $('filter').value = options.includes(old)
    ? old
    : options.find((s) => list.some((r) => label(r) === s)) || 'all'
  limit = 24
  show()
}
for (const id in pages) $(id).onclick = () => select(id)
$('filter').onchange = () => {
  limit = 24
  show()
}
$('more').onclick = () => {
  limit += 24
  show()
}
function show() {
  const filter = $('filter').value
  const list = records().filter((r) => filter === 'all' || label(r) === filter)
  $('list').replaceChildren(...list.slice(0, limit).map(card))
  if (!list.length)
    $('list').append(
      div(
        'card empty',
        make('h2', filter === 'all' ? 'Nothing here yet' : 'No ' + filter + ' items'),
        make(
          'p',
          tab === 'credits'
            ? 'Only contributors who asked for public credit appear here.'
            : 'Refresh for new submissions.',
        ),
      ),
    )
  $('more').hidden = limit >= list.length
}
function card(r) {
  const el = make('article', '', 'card'),
    sample = r.source === 'samples'
  el.append(
    div(
      'flex',
      tag(sample ? 'Test data' : r.kind),
      make('strong', sample ? 'Window #' + r.seq : r.area),
      make('small', r.date + ' UTC'),
      make('small', r.status, r.status),
    ),
  )
  if (sample) {
    const {
      profile,
      windows: [w],
    } = r.submission
    const detail = make('details')
    let reason = 'Ready for replay'
    try {
      buildFor(r)
    } catch (e) {
      reason = e.message
    }
    const meta = [
      'Level ' + (profile.level ?? '—'),
      profile.version || 'Version unknown',
      w.mode,
      w.manualTaps + ' manual taps',
      num(w.rows.bank.delta) + ' s',
    ]
    el.append(make('p', meta.join(' · ')))
    detail.append(
      make('summary', 'Readings & setup · ' + reason),
      table(
        ['Reward', 'Before', 'After', 'Gain / 1k s'],
        Object.entries(w.rows).map(([k, v]) => [
          labels[k],
          v.before,
          v.after,
          (v.rateApproximate ? '≈ ' : '') + num(v.per1000),
        ]),
      ),
      make(
        'pre',
        JSON.stringify(
          { profile, digsite: w.digsite, reader: w.reader, elapsed: w.elapsedSeconds },
          null,
          2,
        ),
      ),
    )
    el.append(detail)
  } else el.append(make('div', r.message, 'message'))
  el.append(
    make(
      'p',
      r.discord
        ? '@' +
            r.discord +
            ' · ' +
            (!r.consent ? 'Private only' : r.approved ? 'Credit published' : 'Requested credit')
        : 'Anonymous',
    ),
  )
  const actions = div('actions')
  const action = (name, to, approve, cls = '') => {
    const btn = make('button', name, cls)
    btn.onclick = async () => {
      if (busy) return
      if (
        approve &&
        !r.approved &&
        !confirm('Show @' + r.discord + ' on the public Thank you page?')
      )
        return
      if (
        r.approved &&
        !approve &&
        !confirm(
          'Remove public credit for this contribution? Other approved entries may still credit this name.',
        )
      )
        return
      busy = true
      btn.disabled = true
      const rev = revision
      try {
        await api('review', {
          kind: r.source,
          id: r.id,
          from: r.status,
          to,
          was: r.approved,
          approve,
        })
        if (rev !== revision) return
        r.status = to
        r.approved = approve
        select(tab, true)
        notice('Saved.')
      } catch (e) {
        if (rev === revision) notice(e.message)
      } finally {
        if (rev === revision) {
          busy = false
          btn.disabled = false
        }
      }
    }
    actions.append(btn)
  }
  if (tab !== 'credits' || !eligible(r)) {
    if (r.status === 'pending')
      action(sample ? 'Accept' : 'Mark reviewed', sample ? 'accepted' : 'reviewed', 0, 'primary')
    if (!sample && r.status === 'reviewed') action('Close', 'closed', r.approved)
    if (r.status !== 'pending') action('Reopen', 'pending', 0)
    if (r.status !== 'excluded') action('Exclude', 'excluded', 0, 'no')
  }
  if (eligible(r) && r.consent)
    action(
      r.approved ? 'Revoke credit' : 'Approve credit',
      r.status,
      1 - r.approved,
      r.approved ? 'no' : 'yes',
    )
  el.append(actions)
  return el
}
// A separate preview source, never inserted or combined with player data.
function practiceRecords() {
  return Array.from({ length: 44 }, (_, i) => {
    const p = demo(),
      j = i % 11
    p.level += j * 2
    p.stats[2] = j
    p.stats[3] = j
    const base = imported(JSON.stringify({ format: 'iom-tools/1', profile: p }))
    const rows = { bank: { delta: 20000 } }
    for (const [k, key] of measures.entries()) {
      const rate =
        [29, 26, 31, 27, 11, 0.85, 60000][k] *
        (1 + j * 0.025) *
        (1 + Math.sin(3.1 * j + i * 0.74) * 0.13 + (i >= 22 ? 0.16 : 0))
      rows[key] = { delta: Math.round(rate * 20) }
    }
    return {
      seq: i + 1,
      date: '2026-01-' + String(1 + Math.floor(i / 2)).padStart(2, '0'),
      status: 'accepted',
      submission: {
        profile: { base, version: 'Practice' },
        windows: [
          {
            mode: 'rabbit',
            manualTaps: 'none',
            levelUnchanged: true,
            rows,
            digsite: { before: {}, after: {} },
          },
        ],
      },
    }
  })
}
for (const k of ['xp', ...measures.slice(0, -1)]) $('reward').add(new Option(labels[k], k))
for (const id of ['reward', 'version', 'exact']) $(id).onchange = analyze
$('demo').onclick = () => {
  practice = !practice
  analyze()
}
function analyze() {
  worker?.terminate()
  $('demo').textContent = practice ? 'Back to live data' : 'Try sample data'
  $('example').hidden = !practice
  $('version').hidden = practice
  const out = $('results')
  const version = practice ? '' : $('version').value,
    target = $('reward').value,
    exact = $('exact').checked
  const records = practice
    ? practiceRecords()
    : inbox.samples
        .filter((r) => r.status === 'accepted')
        .map((r) => ({ seq: r.seq, status: r.status, date: r.date, submission: r.submission }))
  const total = records.filter(
    (r) => !version || version === (r.submission.profile.version || 'Unknown'),
  ).length
  if (!total) {
    out.replaceChildren(
      div(
        'card empty',
        make('h2', 'No accepted windows yet'),
        make('p', 'Review Test data or try the practice dataset to explore the charts.'),
      ),
    )
    return
  }
  const status = make('h2', 'Replaying builds…')
  out.replaceChildren(div('card empty', status))
  const task = (worker = new Worker('/replay.js', { type: 'module' }))
  task.onerror = () => {
    status.textContent = 'Replay failed. Refresh to try again.'
  }
  task.onmessage = ({ data }) => {
    if (worker !== task || !token) return
    if (data.failed) return task.onerror()
    if (data.report) {
      report(data.report, total)
      task.terminate()
    } else status.textContent = 'Replayed ' + data.count + ' of ' + total
  }
  task.postMessage({ records, version, target, exact })
}
function scatter(rows) {
  const svg = (tag, attrs, text = '') => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.textContent = text
    return el
  }
  const chart = svg('svg', {
    viewBox: '0 0 350 208',
    class: 'plot',
    role: 'img',
    'aria-label': 'Predicted versus observed rates. Dots above the diagonal are overpredictions.',
  })
  const max = rows.reduce((a, r) => Math.max(a, r.actual, r.sim), 0) || 1
  const text = (x, y, s, anchor = 'middle') =>
    chart.append(svg('text', { x, y, fill: '#acb0c7', 'font-size': 11, 'text-anchor': anchor }, s))
  for (let i = 0; i <= 4; i++) {
    const y = 172 - i * 39,
      x = 49 + i * 69
    chart.append(
      svg('path', { d: 'M49 ' + y + 'H325 M' + x + ' 16V172', fill: 'none', stroke: '#34394d' }),
    )
    if (i % 2 === 0) {
      const t = ((i * max) / 4).toLocaleString('en', {
        notation: 'compact',
        maximumSignificantDigits: 3,
      })
      text(43, y + 4, t, 'end')
      text(x, 188, t)
    }
  }
  text(49, 10, 'Predicted', 'start')
  text(187, 205, 'Observed')
  chart.append(svg('path', { d: 'M49 172L325 16', stroke: '#ffc56a', 'stroke-dasharray': '4 4' }))
  for (const r of rows) {
    const dot = svg('circle', {
      cx: 49 + (276 * r.actual) / max,
      cy: 172 - (156 * r.sim) / max,
      r: 3.5,
      fill: r.approx ? '#bba4ff' : '#79e1c1',
      opacity: 0.78,
    })
    dot.append(
      svg(
        'title',
        {},
        '#' + r.seq + ' · ' + num(r.actual) + ' observed · ' + num(r.sim) + ' predicted',
      ),
    )
    chart.append(dot)
  }
  return chart
}
function report({ rows, summary: s, motion, skip }, total) {
  const out = $('results')
  const skipped = Object.entries(skip).map(([reason, n]) => reason + ' (' + n + ')')
  out.replaceChildren(
    make(
      'p',
      rows.length +
        ' of ' +
        total +
        ' windows · ' +
        rows.filter((r) => r.approx).length +
        ' rounded · ' +
        labels[$('reward').value] +
        ' per 1,000 seconds',
    ),
  )
  if (skipped.length)
    out.append(div('card', make('strong', 'Skipped windows'), make('p', skipped.join(' · '))))
  if (!s) return
  const metric = (name, value) => div('card', make('small', name), make('b', value))
  const matched = rows.filter((r) => Number.isFinite(r.neighbors))
  const side = div(
    'card',
    make('h2', 'Model comparison'),
    make('p', matched.length + ' matched windows · lower error wins'),
  )
  if (matched.length) {
    side.append(
      table(
        ['Model', 'WAPE', 'Bias', 'MAE'],
        [
          ['Simulator', 'sim'],
          ['5 neighbors', 'neighbors'],
          ['Prior median', 'baseline'],
        ].map(([name, key]) => {
          const m = metrics(matched, key)
          return [name, percent(m.wape), percent(m.bias), num(m.mae)]
        }),
      ),
    )
  } else
    side.append(
      make('p', 'Needs five other builds from earlier days with matching ascension and version.'),
    )
  side.append(make('p', 'Bank spent and simulated time may differ. This is a rate comparison.'))
  out.append(
    div(
      'stats',
      metric('Observed', num(s.observed)),
      metric('Simulator', num(s.predicted)),
      metric('Error · WAPE', percent(s.wape)),
      metric('Signed bias', percent(s.bias)),
    ),
    div(
      'columns',
      div(
        'card',
        make('h2', 'Prediction fit'),
        scatter(rows),
        make('small', 'Gold = perfect fit · Violet = rounded'),
      ),
      side,
    ),
  )
  const shift = div('card', make('h2', 'Data drift'))
  if (motion) {
    const { cutoff, early, late, shifts } = motion
    const rail = div('trend')
    const byDay = Map.groupBy(rows, (r) => r.date)
    const daily = [...byDay].map(([day, list]) => ({ day, error: metrics(list).wape }))
    const max = daily.reduce((m, v) => Math.max(m, v.error || 0), 1)
    for (const { day, error } of daily) {
      const bar = make('i')
      bar.style.height = error == null ? '0' : Math.max(2, (100 * error) / max) + '%'
      bar.style.background = day < cutoff ? 'var(--lav)' : 'var(--mint)'
      bar.title = day + ' · ' + percent(error)
      rail.append(bar)
    }
    shift.append(
      make('p', 'Daily WAPE · Earlier in violet, recent in mint'),
      rail,
      make(
        'p',
        'Split at ' +
          cutoff +
          ' UTC · ' +
          early.n +
          ' earlier / ' +
          late.n +
          ' recent · WAPE ' +
          percent(early.wape) +
          ' → ' +
          percent(late.wape),
      ),
      table(
        ['Distribution', 'Earlier median', 'Recent median', 'KS distance'],
        shifts.map((r) => [r.name, num(r.a), num(r.b), r.d.toFixed(3)]),
      ),
    )
  } else shift.append(make('p', 'Needs 10 windows in each half of the submission days.'))
  const details = div(
    'card',
    make('h2', 'Window predictions'),
    table(
      [
        'Window',
        'Day',
        'Version',
        'Level',
        'Observed',
        'Simulator',
        'Error',
        '5 neighbors',
        'Prior median',
      ],
      rows
        .slice()
        .reverse()
        .map((r) => [
          '#' + r.seq,
          r.date,
          r.version,
          r.level,
          (r.approx ? '≈ ' : '') + num(r.actual),
          num(r.sim),
          num(r.sim - r.actual),
          num(r.neighbors),
          num(r.baseline),
        ]),
    ),
  )
  out.append(shift, details)
}
