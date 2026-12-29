import { cleanFeedback, discordName, feedbackLimit, toolkitVersion } from './community-rules.js'

function pageName() {
  if (document.getElementById('captures')) return 'Test data'
  if (document.getElementById('creditsList')) return 'Thank you'
  return { '#game': 'My Game', '#planner': 'Planner' }[location.hash] || 'Archaeology'
}

const feedback = document.getElementById('feedback')
if (feedback) feedback.onclick = openFeedback

// Newest first. This is the toolkit version, separate from a player's game export.
const releases = [
  {
    version: toolkitVersion,
    date: '29 Dec 2026',
    changes: [
      'Stage push shows the most likely finish, top 10% stage and highest sampled stage.',
      'See the estimated ticks for a 50%, 80% or 90% chance of reaching each stage.',
    ],
  },
  {
    version: 'v0.4.0',
    date: '29 Dec 2026',
    changes: [
      'Farm + Push rechecks purchases and switches as stages unlock. No fixed push share or purchase quota.',
      'Paste screenshots, resume edits and filter by highest stage and ascension.',
      'Repeatable searches, averaged reward modifiers and a closer comparison of the finalists.',
    ],
  },
  {
    version: 'v0.3.0',
    date: '29 Dec 2026',
    changes: [
      'Farm + Push plans one to five levels using both optimizer builds, with separate confidence settings.',
      'Track ticks, upgrade costs, fragment balances and new stat points at every switch.',
      'Tap upgrade levels directly. Enter the speed pool in My Game.',
    ],
  },
  {
    version: 'v0.2.0',
    date: '29 Dec 2026',
    changes: [
      'My Game checks bonuses and upgrades together. Each answer narrows the next question.',
      'Add optional Upgrades or Digsite screenshots and compare changes with your saved build.',
      'Compare your highest stage with the simulated peak. Sharing reviewed corrections is optional.',
    ],
  },
  {
    version: 'v0.1.3',
    date: '29 Dec 2026',
    changes: [
      'Import my stats opens My Game. Manual fill highlights missing bonuses and unread stats.',
      'Rate the suggested upgrades at the end of the import wizard.',
    ],
  },
  {
    version: 'v0.1.2',
    date: '29 Dec 2026',
    changes: [
      'Diggy Diggy Hole now boosts Fragment Gain. Set your spell level and potency rank in Fragment bonuses or My Game → Arcanist.',
    ],
  },
  {
    version: 'v0.1.1',
    date: '29 Dec 2026',
    changes: [
      'My Game now shows how many upgrades were inferred, confirmed or still need a check.',
      'Keep unmatched readings visible while you review bonuses or continue with the other stats.',
    ],
  },
  {
    version: 'v0.1.0',
    date: '29 Dec 2026',
    changes: [
      'Ascension I and II now use at least Obelisk 66, including older saves and imported builds.',
      'Mark OB38 and OB66 rewards as unclaimed in My Game to exclude them from predictions.',
    ],
  },
]

if (feedback) {
  const version = document.createElement('button')
  version.type = 'button'
  version.className = 'version'
  version.textContent = releases[0].version
  version.title = "What's new in IOM Tools"
  version.setAttribute('aria-haspopup', 'dialog')
  feedback.closest('footer').querySelector('a').after(version)
  version.onclick = () => {
    const dialog = document.createElement('dialog')
    dialog.id = 'releaseBox'
    dialog.setAttribute('aria-labelledby', 'releaseTitle')
    dialog.innerHTML = `
      <div class="note-head"><h2 id="releaseTitle">What’s new</h2>
      <button type="button" aria-label="Close release notes">×</button></div>`
    for (const item of releases) {
      const label = document.createElement('h3')
      label.textContent = item.version + ' · ' + item.date
      const list = document.createElement('ul')
      for (const change of item.changes) {
        const li = document.createElement('li')
        li.textContent = change
        list.append(li)
      }
      dialog.append(label, list)
    }
    document.body.append(dialog)
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.onclose = () => dialog.remove()
    dialog.showModal()
  }
}

function openFeedback() {
  const area = pageName()
  const dialog = document.createElement('dialog')
  dialog.id = 'feedbackBox'
  dialog.setAttribute('aria-labelledby', 'feedbackTitle')
  dialog.innerHTML = `
    <div class="note-head"><h2 id="feedbackTitle">Feedback</h2>
    <button type="button" aria-label="Close feedback">×</button></div>
    <form>
      <div class="note-kinds">
        <label><input type="radio" name="kind" value="bug"><span>Bug report</span></label>
        <label><input type="radio" name="kind" value="feedback" checked><span>Feedback</span></label>
        <label><input type="radio" name="kind" value="idea"><span>Idea</span></label>
      </div>
      <div class="note-head"><label for="noteText">Message</label><small id="noteCount"></small></div>
      <textarea id="noteText" required rows="4" maxlength="${feedbackLimit}" autofocus></textarea>
      <label for="noteUser">Discord username <small>Optional</small></label>
      <input id="noteUser" class="discord-field" type="text" placeholder="@username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="33">
      <label class="credit-toggle" hidden><input type="checkbox" id="noteCredit">List my username on the Thank you page after review.</label>
      <p class="note-caption">Sent privately with the page name (${area}). Leave out personal details and game exports.</p>
      <div class="note-error" role="alert"></div>
      <button class="primary" type="submit">Send feedback</button>
    </form>`
  document.body.append(dialog)
  const form = dialog.querySelector('form')
  const message = form.querySelector('textarea'),
    handle = form.querySelector('#noteUser')
  const optIn = form.querySelector('#noteCredit'),
    send = form.querySelector('button')
  const error = form.querySelector('.note-error'),
    close = dialog.querySelector('button')
  let sending = false,
    requestId = crypto.randomUUID()
  close.onclick = () => dialog.close()
  dialog.oncancel = (e) => {
    if (sending) e.preventDefault()
  }
  dialog.onclose = () => dialog.remove()
  function sync() {
    const kind = form.elements.kind.value
    form.querySelector('#noteCount').textContent = message.value.length + ' / ' + feedbackLimit
    message.placeholder = {
      bug: 'What did you try? What happened instead?',
      feedback: 'What worked well or felt confusing?',
      idea: 'What would make this tool more useful?',
    }[kind]
    send.textContent = { bug: 'Send bug report', feedback: 'Send feedback', idea: 'Send idea' }[
      kind
    ]
    optIn.parentElement.hidden = !handle.value.trim()
    send.disabled = !message.value.trim()
  }
  form.oninput = (e) => {
    if (e.target === handle) optIn.checked = false
    error.textContent = ''
    sync()
  }
  sync()
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (sending || send.disabled) return
    let payload
    try {
      const note = cleanFeedback({
        id: requestId,
        kind: form.elements.kind.value,
        area,
        message: message.value,
        discord: handle.value.trim() || undefined,
        publish: optIn.checked,
      })
      if (!note.discord) delete note.discord
      payload = { format: 'iom-feedback/1', consent: true, ...note }
    } catch (err) {
      error.textContent = err.message
      return
    }
    const controls = dialog.querySelectorAll('button,input,textarea')
    for (const el of controls) el.disabled = true
    sending = true
    error.textContent = ''
    send.textContent = 'Sending…'
    try {
      const res = await fetch('./api/feedback', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.status === 429) throw Error('busy')
      if (res.status !== 202 || !(await res.json()).received) throw Error('receipt')
      form.innerHTML =
        '<h3>Thanks for helping.</h3><p class="note-caption">Your message is in the private review queue.' +
        (payload.publish ? ' Your credit request is included.' : '') +
        '</p><button type="button" class="primary">Done</button>'
      form.querySelector('button').onclick = close.onclick
      form.querySelector('button').focus()
    } catch (err) {
      error.textContent =
        err.message === 'busy'
          ? 'The inbox is busy. Try again in a minute.'
          : 'Delivery unconfirmed. Retry here with the same message.'
      for (const el of controls) el.disabled = false
      // Keep the receipt for retries, but never reuse it for an edited message.
      form.addEventListener(
        'input',
        () => {
          requestId = crypto.randomUUID()
        },
        { once: true },
      )
      sync()
    } finally {
      sending = false
      close.disabled = false
    }
  }
  dialog.showModal()
}

async function loadCredits() {
  const status = document.getElementById('creditStatus')
  try {
    const response = await fetch('./api/credits', {
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw Error()
    const { credits } = await response.json()
    for (const group of ['bugs', 'ideas', 'data']) {
      const list = document.getElementById(group)
      const names = credits
        .filter((item) => item.category === group)
        .map((item) => discordName(item.discord))
      for (const name of names) {
        const person = document.createElement('li')
        person.textContent = '@' + name
        list.append(person)
      }
    }
    status.textContent = credits.length ? '' : 'Names will appear here as credits are approved.'
  } catch {
    status.textContent = 'Credits are temporarily unavailable. Please refresh to try again.'
  }
}
if (document.getElementById('creditsList')) loadCredits()
