import { cleanFeedback, discordName, feedbackLimit, toolkitVersion } from './community-rules.js'

function pageName() {
  if (document.getElementById('captures')) return 'Test data'
  if (document.getElementById('creditsList')) return 'Thank you'
  if (!document.getElementById('optimizer')?.hidden && document.querySelector('[data-kind="dino"][aria-pressed="true"]')) return 'Dino'
  return { '#dino': 'Dino', '#game': 'My Game', '#planner': 'Planner' }[location.hash] || 'Archaeology'
}

const feedback = document.getElementById('feedback')
if (feedback) feedback.onclick = openFeedback

// Keep active searches and unsaved inputs in place. Load only the small summary on demand.
if (feedback) {
  const version = document.createElement('a')
  const key = 'iom-tools:patch-read'
  version.className = 'version'
  version.href = '/patches/'
  version.textContent = 'Patch notes · ' + toolkitVersion
  version.setAttribute('aria-haspopup', 'dialog')
  feedback.closest('footer').querySelector('a').after(version)
  function unread() {
    try {
      version.classList.toggle('unread', localStorage.getItem(key) !== toolkitVersion)
    } catch {}
  }
  unread()
  window.addEventListener('storage', unread)
  window.addEventListener('pageshow', unread)
  version.onclick = async (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return
    event.preventDefault()
    const dialog = document.createElement('dialog')
    dialog.id = 'releaseBox'
    dialog.setAttribute('aria-labelledby', 'releaseTitle')
    dialog.innerHTML = `
      <div class="note-head"><h2 id="releaseTitle">Patch notes · ${toolkitVersion}</h2>
      <button type="button" aria-label="Close patch notes">×</button></div>
      <div class="brief" aria-live="polite">Loading highlights…</div>
      <a href="/patches/" target="_blank" rel="noopener">Full notes &amp; all versions ↗</a>`
    document.body.append(dialog)
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.onclose = () => dialog.remove()
    dialog.showModal()
    const box = dialog.querySelector('.brief')
    try {
      const response = await fetch('/patches/summary.json?v=' + toolkitVersion)
      if (!response.ok) throw Error()
      const entry = await response.json()
      if (entry.id !== toolkitVersion || !entry.summary.length) throw Error()
      const heading = document.createElement('h3')
      heading.textContent = entry.title
      const list = document.createElement('ul')
      for (const text of entry.summary) {
        const item = document.createElement('li')
        item.textContent = text
        list.append(item)
      }
      const why = document.createElement('p')
      why.textContent = entry.why
      box.replaceChildren(heading, list, why)
      if (dialog.open) {
        version.classList.remove('unread')
        try {
          localStorage.setItem(key, toolkitVersion)
        } catch {}
      }
    } catch {
      box.textContent = 'Could not load highlights. Open the full notes below.'
    }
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
      <p class="note-caption">Private · ${area}. Omit personal details and saves.</p>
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
      feedback: 'What would you change?',
      idea: 'What would you add?',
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
        '<h3>Feedback sent</h3>' +
        (payload.publish ? '<p class="note-caption">Credit requested</p>' : '') +
        '<button type="button" class="primary">Done</button>'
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
