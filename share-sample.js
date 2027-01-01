import { publicCredit } from './community-rules.js'

export const endpoint = './api/samples'

// Both screens share the same opt-in, payload preview and credit policy.
export function shareSample(area, payload, { quick = false, onBusy = () => {}, onReceived }) {
  area.innerHTML = `
    ${quick ? '<strong>Help improve the sim</strong><p>Share good matches and misses alike. Only the numbers and build go to private review. Your screenshots stay here.</p>' : '<strong>Contribute to the beta</strong><p>Share your readings and settings for private review. Screenshots stay on this device.</p>'}
    <label class="credit-toggle"><input type="checkbox" id="dataCredit">Credit me on the Thank you page (optional)</label>
    <div id="creditEntry" hidden>
      <input aria-label="Discord username" class="discord-field" type="text" placeholder="Discord username" spellcheck="false" autocapitalize="none" maxlength="33" autocomplete="off">
      <p class="credit-hint">Only your username will be public after approval. Credit applies to new samples.</p>
      <div class="credit-error" role="alert"></div>
    </div>
    <details><summary>Exactly what will be sent</summary><pre></pre></details>
    <label class="check"><input id="dataConsent" type="checkbox">${
      quick
        ? payload.windows[0].levelUp === 'changed'
          ? 'Rabbit mode, all abilities on Auto, no manual taps. I agree to share these readings and my starting build for private review.'
          : 'Same build, rabbit mode, all abilities on Auto, no manual taps or purchases. I agree to share my readings, build and prediction for private review.'
        : 'I agree to share this data for storage and review.'
    }</label>
    <button class="primary" disabled>${quick ? 'Share results' : 'Submit for review'}</button><p role="status"></p>`
  const box = area.querySelector('#dataConsent')
  const opt = area.querySelector('#dataCredit')
  const field = area.querySelector('.discord-field')
  const error = area.querySelector('.credit-error')
  const send = area.querySelector('button')
  const info = area.querySelector('[role="status"]')
  function sync() {
    area.querySelector('#creditEntry').hidden = !opt.checked
    let credit
    error.textContent = ''
    if (opt.checked) {
      try {
        credit = publicCredit({ discord: field.value, publish: true })
      } catch (err) {
        if (field.value.trim()) error.textContent = err.message
      }
    }
    const body = { ...payload, consent: true, ...(credit ? { credit } : {}) }
    area.querySelector('pre').textContent = JSON.stringify(body, null, 2)
    send.disabled = !box.checked || (opt.checked && !credit)
    return body
  }
  opt.onchange = () => {
    if (!opt.checked) field.value = ''
    box.checked = false
    sync()
    if (opt.checked) field.focus()
  }
  field.oninput = () => {
    box.checked = false
    sync()
  }
  box.onchange = sync
  sync()
  send.onclick = async () => {
    if (!box.checked || send.disabled) return
    const body = sync()
    if (send.disabled) return
    box.disabled = opt.disabled = field.disabled = send.disabled = true
    onBusy(true)
    info.textContent = 'Submitting…'
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      })
      if (res.status !== 202 || (await res.json()).received !== true) throw Error()
      info.textContent = body.credit
        ? 'Received for review. We credit new captures after approval. Repeat captures keep their original credit.'
        : 'Received for review. Repeat captures count once.'
      send.textContent = 'Submitted'
      onReceived()
    } catch {
      onBusy(false)
      info.textContent = 'Receipt unconfirmed. Retry when online. Identical readings count once.'
      box.disabled = opt.disabled = field.disabled = false
      sync()
    }
  }
}
