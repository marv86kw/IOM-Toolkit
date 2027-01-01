import { reviewInbox } from './crop-ui.js'
import { stage, study } from './dev.js'
import { reportView, reviewFlags } from './lab-ui.js'
let closeReport, closeStage, closeStudy
function clearStudy() {
  closeStudy?.()
  closeStudy = null
  $('studyPanel').open = false
}
function clearPrivateViews() {
  clearStudy()
  closeReport?.()
  closeStage?.()
  closeReport = closeStage = null
}
import { mountExperiment } from './experiment-ui.js'
import { upgrades } from './tables.js'
import { readings } from './infer.js'
import { ratingReasons, toolkitVersion } from './community-rules.js'
import { labels, measures, imported } from './pilot-data.js'
import { demo } from './profile.js'
import { contribution, windowKey } from './submission.js'
import { buildFor, metrics, predictionSource } from './accuracy.js'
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
  models: 'Model Lab',
  staging: 'Staging',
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
  if (!['login', 'passkey-options', 'passkey-login'].includes(action)) {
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
    throw Error(
      action === 'passkey-login'
        ? 'Passkey not recognized. Try your owner key.'
        : 'Check your key and device clock, then unlock again.',
    )
  }
  if (response.status === 409) throw Error('The record changed. Refresh before reviewing it again.')
  if (!response.ok) throw Error('Request failed. Refresh before retrying.')
  return response.json()
}
let releaseComparison
function clearExperiment() {
  releaseComparison?.()
  releaseComparison = null
  $('compareModels').hidden = true
  $('compareModels').open = false
}
function lock() {
  clearPrivateViews()
  clearExperiment()
  const previous = token
  revision++
  promptController?.abort()
  $('passSetup').hidden = true
  $('pass').disabled = false
  $('managePass').disabled = false
  clearTimeout(timeout)
  worker?.terminate()
  worker = null
  token = ''
  deadLine = 0
  practice = false
  localReport = null
  ownerReport = null
  $('myRuns').hidden = true
  resetSource()
  $('reportFile').value = ''
  $('example').textContent = ''
  $('exact').checked = false
  busy = false
  inbox = { feedback: [], samples: [] }
  $('tools').hidden = $('desk').hidden = true
  $('gate').hidden = false
  for (const id of ['list', 'results', 'analysis', 'version', 'filter', 'creditCategory'])
    $(id).replaceChildren()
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
$('release').textContent = toolkitVersion
const allowedSite =
  location.origin === 'https://iom-tools.pages.dev' ||
  (location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname))
const canUsePasskey =
  allowedSite &&
  window.isSecureContext &&
  window.PublicKeyCredential?.parseRequestOptionsFromJSON &&
  PublicKeyCredential.parseCreationOptionsFromJSON &&
  PublicKeyCredential.prototype.toJSON
let promptController
if (canUsePasskey) {
  $('pass').hidden = false
  $('unlock').classList.remove('primary')
  $('gateNote').textContent =
    'Use your fingerprint or screen lock for 30 minutes of access. First time? Choose your owner key once to set up a passkey.'
}
function showManagement(enrolled) {
  $('passHint').textContent = enrolled
    ? 'Passkey enabled. Keep your owner key for recovery.'
    : 'Use your fingerprint or screen lock next time. Keep the key file for recovery.'
  $('managePass').textContent = enrolled ? 'Remove passkey' : 'Set up passkey'
  $('managePass').classList.toggle('primary', !enrolled)
  $('managePass').onclick = () => passkey(enrolled ? 'remove' : 'create')
  $('passSetup').hidden = false
}
async function beginSession(auth, time, fromFile) {
  const rev = revision
  token = auth.token
  deadLine = time + auth.ttl * 1000
  timeout = setTimeout(lock, deadLine - Date.now())
  $('gate').hidden = true
  $('tools').hidden = false
  const requested = location.hash.slice(1)
  tab = Object.hasOwn(pages,requested) ? requested : location.pathname.startsWith('/dev') ? 'models' : 'feedback'
  const status = fromFile && canUsePasskey ? api('passkey-status', {}).catch(() => null) : null
  await load()
  const info = await status
  if (rev !== revision || !fromFile || !canUsePasskey) return
  if (info) showManagement(info.enrolled)
  else notice('Passkey setup is unavailable. You can still use your key file.')
}
async function passkey(mode) {
  const rev = revision
  const registering = mode === 'create'
  if (
    mode === 'remove' &&
    !confirm('Remove the passkey and end all passkey sessions? Keep your owner key to sign in.')
  )
    return
  $('pass').disabled = $('unlock').disabled = $('managePass').disabled = true
  notice('')
  try {
    if (mode === 'remove') {
      await api('passkey-remove', {})
      if (rev === revision) showManagement(false)
      return
    }
    const { options } = await api(registering ? 'passkey-create' : 'passkey-options', {})
    if (rev !== revision) return
    if (!options)
      return notice('No passkey available. Choose your owner key to sign in and set one up.')
    promptController = new AbortController()
    const signal = promptController.signal
    const credential = registering
      ? await navigator.credentials.create({
          publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
          signal,
        })
      : await navigator.credentials.get({
          publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
          signal,
        })
    if (rev !== revision || !credential) return
    const time = Date.now()
    const result = await api(registering ? 'passkey-enroll' : 'passkey-login', {
      challenge: options.challenge,
      response: credential.toJSON(),
    })
    if (rev !== revision) return
    if (registering) {
      showManagement(true)
      notice('Passkey ready. Tap Lock to try it.')
    } else await beginSession(result, time, false)
  } catch (error) {
    if (rev === revision || !token)
      notice(
        error.name === 'NotAllowedError'
          ? 'Verification cancelled or unavailable. Your owner key still works.'
          : 'Could not verify that passkey. Try again or use your owner key.',
      )
  } finally {
    if (rev === revision) {
      promptController = null
      $('pass').disabled = $('unlock').disabled = $('managePass').disabled = false
    }
  }
}
$('pass').onclick = () => passkey('get')
$('unlock').onclick = () => $('key').click()
$('key').onchange = async () => {
  const file = $('key').files[0]
  $('key').value = ''
  if (!file) return
  $('pass').disabled = $('unlock').disabled = true
  const rev = revision
  try {
    if (!allowedSite) throw Error('Open the production site.')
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
    await beginSession(auth, time, true)
  } catch (e) {
    notice(e.name === 'Error' ? e.message : 'Could not open that file. Choose the IOM owner key.')
  } finally {
    if (rev === revision) $('pass').disabled = $('unlock').disabled = false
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
    const [feedback, samples, summary, corrections, saved] = await Promise.all([
      fetchRows('feedback'),
      fetchRows('samples'),
      api('ratings', {}).catch(() => null),
      correctionRows().catch(() => null),
      api('private-report', {}).catch(() => null),
    ])
    if (rev !== revision) return
    inbox = { feedback, samples }
    showRatings(summary?.rows)
    showCorrections(corrections)
    if (!practice) reviewInbox(ratings,api)
    const first = $('desk').hidden
    const viewingSaved = ownerReport && localReport === ownerReport
    let problem = !saved
    try {
      ownerReport = saved?.report ? readReport(saved.report, true) : null
    } catch {
      problem = true
      ownerReport = null
    }
    $('myRuns').hidden = !ownerReport
    if (ownerReport && (first || viewingSaved)) useReport(ownerReport)
    else if (viewingSaved) {
      localReport = null
      resetSource()
    }
    notice(problem ? 'Your private report could not load. Tap Refresh to retry.' : '')
    $('desk').hidden = false
    const before = $('version').value
    $('version').replaceChildren(new Option('All game versions', ''))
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
const requestedCredit = (r) => r.consent && r.discord && r.status !== 'excluded'
const creditRequests = () => [...inbox.feedback, ...inbox.samples].filter(requestedCredit)
const creditCategory = (r) =>
  r.source === 'samples' ? 'data' : r.kind === 'bug' ? 'bugs' : 'ideas'
const creditGroups = {
  all: 'All categories',
  ideas: 'Feedback & improvements',
  bugs: 'Bugs & errors',
  data: 'Test data',
}
const creditLabels = {
  unpublished: 'Unpublished',
  waiting: 'Ready to credit',
  'needs review': 'Needs review',
  approved: 'Published',
  all: 'All requests',
}
function creditSummary(r) {
  if (!r.discord) return 'Anonymous'
  const name = '@' + r.discord + ' · '
  if (!requestedCredit(r)) return name + 'Private only'
  if (r.approved) return name + 'Credit published'
  return name + (eligible(r) ? 'Ready to credit' : 'Credit requested · Needs review')
}
const states = {
  feedback: ['pending', 'reviewed', 'closed', 'excluded'],
  samples: ['pending', 'accepted', 'excluded'],
  credits: ['unpublished', 'waiting', 'needs review', 'approved'],
}
function records() {
  if (tab !== 'credits') return inbox[tab]
  const category = $('creditCategory').value
  return creditRequests()
    .filter((r) => category === 'all' || creditCategory(r) === category)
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
const matches = (r, filter) =>
  filter === 'all' || (filter === 'unpublished' ? !r.approved : label(r) === filter)
const filterTitle = (s) =>
  tab === 'credits' ? creditLabels[s] : s[0].toUpperCase() + s.slice(1)
function select(page, preserve = false) {
  clearExperiment()
  worker?.terminate()
  tab = page
  clearPrivateViews()
  if (!preserve) history.replaceState(null, '', location.pathname + '#' + page)
  const requests = creditRequests()
  for (const [id, name] of Object.entries(pages)) {
    const count =
      id === 'credits'
        ? requests.filter((r) => !r.approved).length
        : inbox[id]?.filter((r) => r.status === 'pending').length
    $(id).textContent = (id === 'credits' ? 'Credits' : name) + (count ? ' · ' + count : '')
    $(id).setAttribute('aria-pressed', String(id === tab))
  }
  ratings.hidden = tab !== 'feedback'
  $('lab').hidden = tab !== 'models'
  $('stage').hidden = tab !== 'staging'
  $('queue').hidden = tab === 'models' || tab === 'staging'
  if (tab === 'staging') {
    closeStage = stage($('preview'), api)
    return
  }
  if (tab === 'models') {
    analyze()
    return
  }
  $('heading').textContent = pages[tab]
  const category = $('creditCategory')
  $('creditHelp').hidden = category.hidden = tab !== 'credits'
  if (tab === 'credits') {
    const old = preserve && category.value
    category.replaceChildren(
      ...Object.entries(creditGroups).map(([key, title]) => {
        const count = requests.filter((r) => key === 'all' || creditCategory(r) === key).length
        return new Option(title + ' · ' + count, key)
      }),
    )
    if (old) category.value = old
  }
  showFilters(preserve)
}
function showFilters(preserve) {
  const list = records(),
    old = preserve ? $('filter').value : null
  const options = [...states[tab], 'all']
  $('filter').replaceChildren(
    ...options.map((s) => {
      const count = list.filter((r) => matches(r, s)).length
      return new Option(filterTitle(s) + ' · ' + count, s)
    }),
  )
  $('filter').value = options.includes(old)
    ? old
    : options.find((s) => list.some((r) => matches(r, s))) || 'all'
  limit = 24
  show()
}
$('creditCategory').onchange = () => showFilters(true)
for (const id in pages) $(id).onclick = () => select(id)
$('studyPanel').ontoggle = () => {
  if (!$('studyPanel').open || !token || tab !== 'models') return clearStudy()
  closeStudy ??= study($('study'), api)
}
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
  const list = records().filter((r) => matches(r, filter))
  $('list').replaceChildren(...list.slice(0, limit).map(card))
  if (!list.length)
    $('list').append(
      div(
        'card empty',
        make('h2', tab === 'credits' ? 'No matching requests' :
          filter === 'all' ? 'Nothing here yet' : 'No ' + filter + ' items'),
        make(
          'p',
          tab === 'credits'
            ? 'Only public credit requests appear here. Check the category and status filters.'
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
      tag(tab === 'credits' ? creditGroups[creditCategory(r)] : sample ? 'Test data' : r.kind),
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
      ...(w.levelUp ? ['→ ' + w.digsite.after.level, 'Build ' + w.levelUp] : []),
      w.mode,
      w.manualTaps + ' manual taps',
      num(w.rows.bank.delta) + ' s',
    ]
    el.append(make('p', meta.join(' · ')))
    if (r.status === 'pending') el.append(reviewFlags(r))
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
    if (r.status === 'accepted' && reason === 'Ready for replay') {
      const open = make('button', 'Sim vs actual', 'goto')
      open.onclick = () => {
        localReport = null
        practice = false
        resetSource()
        selectedWindow = r.seq
        $('version').value = ''
        $('exact').checked = false
        select('models')
        $('lab').scrollIntoView()
      }
      el.append(open)
    }
  } else el.append(make('div', r.message, 'message'))
  el.append(make('p', creditSummary(r)))
  const actions = div('actions')
  const action = (name, to, approve, cls = '', publishOnReview = false) => {
    const btn = make('button', name, cls)
    btn.onclick = async () => {
      if (busy) return
      if (approve && !r.approved) {
        const verb = publishOnReview
          ? sample ? 'Accept this sample and list' : 'Mark this reviewed and list'
          : 'List'
        const group = creditGroups[creditCategory(r)]
        if (!confirm(`${verb} @${r.discord} under ${group} on the public Thank you page?`)) return
      }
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
          ...(publishOnReview ? { publishOnReview: true } : {}),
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
    if (r.status === 'pending') {
      const next = sample ? 'accepted' : 'reviewed'
      if (requestedCredit(r) && r.approved === 0) {
        action(sample ? 'Accept & credit' : 'Review & credit', next, 1, 'primary', true)
        action(sample ? 'Accept only' : 'Review only', next, 0)
      } else action(sample ? 'Accept' : 'Mark reviewed', next, 0, 'primary')
    }
    if (!sample && r.status === 'reviewed') action('Close', 'closed', r.approved)
    if (r.status !== 'pending') action('Reopen', 'pending', 0)
    if (r.status !== 'excluded') action('Exclude', 'excluded', 0, 'no')
  }
  if (eligible(r) && requestedCredit(r))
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
let localReport = null
let ownerReport = null
let selectedWindow
function resetSource() {
  $('source').replaceChildren()
  selectedWindow = undefined
}
function readReport(data, stored) {
  if (data.format !== 'iom-tools/field-1') throw Error()
  const { profile, windows } = contribution(data.profile, data.windows)
  if (new Set(windows.map(windowKey)).size !== windows.length) throw Error()
  return {
    stored,
    reconstructed: data.reconstructed === true,
    records: windows.map((w, i) => ({
      seq: i + 1,
      date: stored ? 'My run' : 'Local',
      status: 'accepted',
      submission: { profile, windows: [w] },
    })),
  }
}
function useReport(report) {
  clearStudy()
  localReport = report
  practice = false
  $('exact').checked = false
  resetSource()
  const sources = report.records.map((r) => predictionSource(r.submission.windows[0]))
  const saved = sources[0]
  if (saved && sources.every((key) => key === saved))
    $('source').add(new Option('Saved ' + saved, saved, true, true))
}
$('myRuns').onclick = () => {
  if (!ownerReport) return
  useReport(ownerReport)
  notice('')
  analyze()
}
$('openReport').onclick = () => $('reportFile').click()
$('reportFile').onchange = async () => {
  const rev = revision
  const file = $('reportFile').files[0]
  $('reportFile').value = ''
  if (!file || !token) return
  try {
    if (file.size > 512000) throw Error()
    const data = JSON.parse(await file.text())
    if (rev !== revision || !token || tab !== 'models') return
    // A local import never enters the inbox, moderation flow or network.
    useReport(readReport(data, false))
    notice('')
    analyze()
  } catch {
    if (rev === revision) notice('Choose a Test data report with 1–8 distinct, valid windows.')
  }
}
for (const k of ['xp', ...measures.slice(0, -1)]) $('reward').add(new Option(labels[k], k))
for (const id of ['reward', 'version', 'exact', 'source']) $(id).onchange = analyze
$('demo').onclick = () => {
  clearStudy()
  practice = !practice && !localReport
  localReport = null
  resetSource()
  notice('')
  analyze()
}
function analyze(event) {
  // Keep the replay cache only when changing the chart's reward. Any data
  // or source change discards the whole worker, including the local report.
  const reuse = event?.target === $('reward') && worker
  if (!reuse) {
    worker?.terminate()
    worker = null
  }
  const preview = Boolean(practice || localReport)
  $('myRuns').hidden = !ownerReport || localReport === ownerReport
  $('demo').textContent = preview ? 'Community data' : 'Try sample data'
  $('example').hidden = !preview
  $('example').textContent = localReport
    ? (localReport.stored ? 'My runs · Private' : 'Private report · On this device only') +
      (localReport.reconstructed ? ' · Reconstructed build' : '') +
      ' · Excluded from community results.'
    : 'Practice dataset · Synthetic observations. No player records or changes.'
  $('version').hidden = preview
  const out = $('results')
  $('analysis').replaceChildren()
  $('drill').hidden = true
  const version = preview ? '' : $('version').value,
    target = $('reward').value,
    exact = $('exact').checked
  const records =
    localReport?.records ??
    (practice
      ? practiceRecords()
      : inbox.samples
          .filter((r) => r.status === 'accepted')
          .map((r) => ({ seq: r.seq, status: r.status, date: r.date, submission: r.submission })))
  if (event?.target !== $('reward')) {
    closeReport?.()
    closeReport = reportView($('labReport'), {
      api, records: records.filter(r=>!version || (r.submission.profile.version || 'Unknown')===version),
      archived: !!localReport?.stored, exact,
      pending: practice ? [] : inbox.samples.filter(r=>r.status==='pending'), review:()=>select('samples'),
    })
    const wasOpen =
      $('compareModels').open && [$('version'), $('exact'), $('source')].includes(event?.target)
    clearExperiment()
    if (records.length) {
      $('compareModels').hidden = false
      $('compareModels').open = wasOpen
      const scope = practice
        ? 'Practice · synthetic'
        : localReport
          ? (localReport.stored ? 'My runs' : 'Local report') +
            (localReport.reconstructed ? ' · reconstructed' : '')
          : 'Accepted community runs'
      releaseComparison = mountExperiment($('experiment'), {
        records,
        source: scope,
        exact,
        version,
      })
    }
  }
  const saved = new Set(
    records.map((r) => predictionSource(r.submission.windows[0])).filter(Boolean),
  )
  const source =
    ['raw', 'stacked'].includes($('source').value) || saved.has($('source').value)
      ? $('source').value
      : ''
  const menu = $('source')
  menu.replaceChildren(new Option('Current replay · ' + toolkitVersion, ''))
  menu.add(new Option('Raw rolls · ' + toolkitVersion, 'raw'))
  menu.add(new Option('Current combat · legacy Gleaming XP', 'stacked'))
  for (const key of saved) menu.add(new Option('Saved ' + key, key))
  menu.value = source
  const total = records.filter(
    (r) =>
      (!version || version === (r.submission.profile.version || 'Unknown')) &&
      (!saved.has(source) || predictionSource(r.submission.windows[0]) === source),
  ).length
  if (!total) {
    out.replaceChildren(
      div(
        'card empty',
        make('h2', records.length ? 'No matching windows' : 'No accepted windows yet'),
        make(
          'p',
          records.length
            ? 'Change the game version or prediction filter.'
            : 'Open a local report or review pending submissions in Test data.',
        ),
      ),
    )
    return
  }
  const status = make('h2', saved.has(source) ? 'Reading predictions…' : 'Replaying builds…')
  if (!reuse) out.replaceChildren(div('card empty', status))
  const task = reuse || (worker = new Worker('/replay.js', { type: 'module' }))
  task.onerror = () => {
    if (worker !== task || !token) return
    task.terminate()
    worker = null
    out.replaceChildren(div('card empty', status))
    status.textContent = 'Replay failed. Refresh to try again.'
  }
  task.onmessage = ({ data }) => {
    if (worker !== task || !token) return
    if (data.failed) return task.onerror()
    if (data.report) {
      report(data.report, total)
    } else status.textContent = 'Replayed ' + data.count + ' of ' + total
  }
  task.postMessage({ records, version, target, exact, source })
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
const amount = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, notation: 'compact' })
const signed = (n) =>
  !Number.isFinite(n) ? '—' : Math.abs(n) < 0.05 ? '0%' : (n > 0 ? '+' : '−') + percent(Math.abs(n))
const delta = (g) => (g.approximate && g.error != null ? '≈' : '') + signed(g.error)
const bankLabel = (w) => (w.rounded ? '≈ ' : '') + num(w.bank) + ' s'
const sourceLabel = () => $('source').selectedOptions[0].textContent
function copyButton(title, lines) {
  const button = make('button', title, 'copy')
  const box = div('copy-box', button)
  button.onclick = async () => {
    const text = lines().join('\n')
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = 'Copied'
      setTimeout(() => {
        button.textContent = title
      }, 1800)
    } catch {
      const field = make('textarea')
      field.readOnly = true
      field.value = text
      field.setAttribute('aria-label', 'Summary to copy')
      box.replaceChildren(field)
      field.select()
    }
  }
  return box
}
function diagnostics(w) {
  const details = make('details')
  details.append(make('summary', 'Timing & counter precision'))
  if (w.clock) {
    details.append(
      table(
        ['Measure', 'Sim', 'Actual', 'Error'],
        [
          ['All fragments', w.clock.fragments],
          ['XP / fragment', w.clock.ratio],
        ].map(([name, v]) => [
          name,
          amount.format(v.predicted),
          amount.format(v.actual),
          signed(v.error),
        ]),
      ),
      make(
        'p',
        'XP per fragment removes bank time from both sides. A gap here points beyond a shared timing error. Totals can hide differences by rarity.',
      ),
    )
  } else {
    details.append(
      make(
        'p',
        'The timing check needs XP and a positive total across all unlocked fragment types.',
      ),
    )
  }
  const ranges = w.gains.filter((g) => g.bounds)
  if (ranges.length) {
    details.append(
      table(
        ['Display rounding', 'Low error', 'High error'],
        ranges.map((g) => [labels[g.key], signed(g.bounds[0]), signed(g.bounds[1])]),
      ),
      make(
        'p',
        'Range from abbreviated readings alone, assuming the display rounds or truncates consistently. It excludes randomness in the dig.',
      ),
    )
  }
  const blocks = make('details'),
    pick = make('select'),
    checks = w.checks
  const body = div('block-readout')
  blocks.append(
    make('summary', 'Check a block reward'),
    make(
      'p',
      'Current rules · XP Mod ' +
        num(checks.xpChance * 100) +
        '% at ' +
        num(checks.xpMod) +
        '×' +
        (checks.gleam
          ? ' · Gleaming ' + num(checks.gleam * 100) + '% at ' + num(checks.multi) + '×'
          : ''),
    ),
  )
  pick.setAttribute('aria-label', 'Block family and tier')
  for (const row of checks.rows) pick.add(new Option(row.label, row.id))
  if (checks.rows.some((r) => r.id === 'myth3')) pick.value = 'myth3'
  const display = (v) =>
    v.toLocaleString('en-US', { minimumFractionDigits: v < 100 ? 3 : 0, maximumFractionDigits: 3 })
  pick.onchange = () => {
    const row = checks.rows[pick.selectedIndex]
    body.replaceChildren(
      table(
        ['Condition', 'Panel XP', 'Fragments'],
        row.cases.map((c) => [
          (c.gleam ? 'Gleaming' : 'Normal') + (c.mod ? ' + mod' : ''),
          display(c.xp),
          display(c.frag),
        ]),
      ),
    )
    const gleam = row.cases.filter((c) => c.gleam)
    if (gleam.length)
      body.append(
        make(
          'p',
          'Previous Gleaming XP estimate was ' +
            display(gleam[0].stackedXP) +
            ' XP or ' +
            display(gleam[1].stackedXP) +
            ' with XP Mod.',
        ),
      )
  }
  pick.onchange()
  blocks.append(
    pick,
    body,
    make(
      'p',
      'Read each icon separately. XP Mod increases XP. Gleaming and Loot Mod multiply fragment rewards together. Values shown here estimate the Digsite panel.',
    ),
  )
  return [details, blocks]
}

// Only the explicitly displayed numerical results go into the copy action.
function comparisons(windows, rewards) {
  const root = $('results')
  const exact = $('exact').checked
  if (!windows.length) {
    root.replaceChildren(
      div(
        'card empty',
        make('h2', 'No comparable windows'),
        make(
          'p',
          exact
            ? 'Turn off Exact counters only to include rounded readings.'
            : 'See skipped windows below.',
        ),
      ),
    )
    return
  }
  const scope = practice
    ? 'Synthetic practice'
    : localReport
      ? localReport.reconstructed
        ? 'Private reconstructed build'
        : 'Private report'
      : 'Accepted data'
  const context = scope + ' · ' + sourceLabel()
  const chooser = make('select')
  chooser.setAttribute('aria-label', 'Test window')
  for (const w of windows)
    chooser.add(new Option('#' + w.seq + ' · ' + w.date + ' · ' + bankLabel(w), w.seq))
  if (windows.some((w) => w.seq === selectedWindow)) chooser.value = String(selectedWindow)
  const content = div('window-body')
  function showWindow() {
    const w = windows[chooser.selectedIndex]
    selectedWindow = w.seq
    const gains = table(
      ['Gain', 'Predicted', 'Actual', 'Error'],
      w.gains.map((g) => [
        labels[g.key],
        amount.format(g.predicted),
        amount.format(g.actual),
        delta(g),
      ]),
    )
    gains.classList.add('gains')
    const readings = make('details')
    readings.append(
      make('summary', 'Build & readings'),
      make(
        'p',
        'Game ' +
          w.version +
          ' · Ascension ' +
          w.asc +
          ' · Stamina ' +
          w.stamina +
          ' · Speed Mod Pool ' +
          num(w.speed),
      ),
      make('p', 'STR / AGI / PER / INT / LCK / DIV / COR'),
      make('strong', w.points.join(' / ')),
      table(
        ['Counter', 'Before', 'After'],
        w.readings.map(([k, a, b]) => [labels[k], a ?? '—', b ?? '—']),
      ),
      make(
        'p',
        w.saved
          ? 'Saved ' + w.saved + ' available in the prediction menu.'
          : 'No original prediction saved.',
      ),
    )
    const meta = bankLabel(w) + ' · Lv ' + w.level + ' · ' + num(w.n) + ' digs'
    const note =
      '+ high, − low' +
      (w.gains.some((g) => g.approximate) ? ' · ≈ rounded counters' : '') +
      (w.gains.some((g) => !g.actual) ? ' · No percentage for zero gain' : '')
    content.replaceChildren(
      div(
        'flex spread',
        make('strong', meta, 'sample-meta'),
        copyButton('Copy result', () => [
          'IOM Tools · ' + context,
          'One observation · ' + meta + ' · ' + note,
          ...w.gains.map(
            (g) =>
              labels[g.key] +
              ' · ' +
              amount.format(g.predicted) +
              ' predicted / ' +
              amount.format(g.actual) +
              ' actual (' +
              delta(g) +
              ')',
          ),
        ]),
      ),
      gains,
      make('p', note),
    )
    if (w.saved) {
      const toggle = make(
        'button',
        $('source').value ? 'View current replay' : 'View saved ' + w.saved,
        'goto',
      )
      toggle.onclick = () => {
        $('source').value = $('source').value ? '' : w.saved
        analyze()
      }
      content.append(toggle)
    }
    content.append(...diagnostics(w))
    if (!practice) content.append(readings)
  }
  chooser.onchange = showWindow
  showWindow()
  const detail = div(
    'card lab-panel',
    div('flex spread', make('h2', 'Sim vs actual'), chooser),
    content,
  )
  const count =
    windows.length +
    (windows.length === 1 ? ' window' : ' windows') +
    ' · ' +
    windows.filter((w) => w.gains.some((g) => g.approximate)).length +
    ' rounded'
  const versions =
    localReport || practice ? '' : ' · ' + $('version').selectedOptions[0].textContent
  const summary = div(
    'card lab-panel',
    div(
      'flex spread',
      make('h2', 'Error by reward'),
      copyButton('Copy summary', () => [
        'IOM Tools · ' + context + versions,
        count + (exact ? ' · Exact only' : '') + ' · per 1,000 banked seconds',
        ...rewards
          .filter((r) => r.n)
          .map(
            (r) =>
              labels[r.key] +
              ' · n=' +
              r.n +
              ' · WAPE ' +
              percent(r.wape) +
              ' · bias ' +
              signed(r.bias),
          ),
        'WAPE measures absolute error. Positive bias means high. One player can contribute several windows.',
      ]),
    ),
    make('p', count),
    table(
      ['Reward', 'N', 'Rounded', 'WAPE', 'Bias'],
      rewards.map((r) => [labels[r.key], r.n, r.rounded, percent(r.wape), signed(r.bias)]),
    ),
    make(
      'p',
      'WAPE measures absolute error per 1,000 seconds. Bias shows direction. N counts windows.',
    ),
  )
  root.replaceChildren(div('columns overview', detail, summary))
  if (localReport && windows.length > 1) {
    const totals = []
    for (const [name, rows] of [
      ['Arch XP', windows.map((w) => w.gains.find((g) => g.key === 'xp'))],
      ['Fragments', windows.map((w) => w.clock?.fragments)],
    ]) {
      if (!rows.every(Boolean)) continue
      const sum = (key) => rows.reduce((n, row) => n + row[key], 0)
      const predicted = sum('predicted'),
        actual = sum('actual')
      const difference = actual > 0 ? (predicted / actual - 1) * 100 : null
      totals.push([
        name,
        amount.format(predicted),
        amount.format(actual),
        difference === null ? '—' : (difference > 0 ? '+' : '') + difference.toFixed(2) + '%',
      ])
    }
    if (totals.length) {
      const seconds = windows.reduce((n, w) => n + w.bank, 0)
      const combined = div(
        'card lab-panel combined',
        make(
          'h2',
          windows.length +
            ' runs combined · ' +
            (windows.some((w) => w.rounded) ? '≈ ' : '') +
            num(seconds) +
            ' s',
        ),
        table(['Gain', 'Predicted', 'Actual', 'Error'], totals),
        make('p', 'Each run counts once. Negative error means the simulation came in low.'),
      )
      root.prepend(combined)
    }
  }
}
function report({ rows, summary: s, motion, skip, windows, rewards }, total) {
  comparisons(windows, rewards)
  $('drill').hidden = false
  const out = $('analysis')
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
      metric('Signed bias', signed(s.bias)),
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
  const days = [...Map.groupBy(rows, (r) => r.date)]
  if (days.length > 1)
    out.append(
      div(
        'card',
        make('h2', 'Daily error · ' + labels[$('reward').value]),
        make('p', 'Submission date (UTC) · per 1,000 seconds'),
        table(
          ['Date', 'N', 'WAPE', 'Bias'],
          days.reverse().map(([date, list]) => {
            const m = metrics(list)
            return [date, m.n, percent(m.wape), signed(m.bias)]
          }),
        ),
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
        'Gap',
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
          signed(r.actual > 0 ? (100 * (r.sim - r.actual)) / r.actual : null),
          num(r.neighbors),
          num(r.baseline),
        ]),
    ),
  )
  for (const [i, cell] of details.querySelectorAll('tbody td:first-child').entries()) {
    const link = make('button', cell.textContent, 'goto')
    link.onclick = () => {
      const chooser = $('results').querySelector('select')
      chooser.value = String(rows.at(-i - 1).seq)
      chooser.onchange()
      chooser.focus({ preventScroll: true })
      $('results').scrollIntoView()
    }
    cell.replaceChildren(link)
  }
  out.append(shift, details)
}
