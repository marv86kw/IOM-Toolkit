import { publicNames } from './community-rules.js'

// The server sends approved categories and handles only. Descriptions here are
// public labels. Feedback text and sample details never reach the page.
const descriptions = {
  bugs: 'Reported an error in IOM Tools.',
  ideas: 'Shared feedback or suggested an improvement.',
  data: 'Shared dig results to test the simulator.',
}

export function creditGroups(rows, existing = {}) {
  const groups = {}
  const approved = publicNames(rows)
  for (const category of Object.keys(descriptions)) {
    const seen = new Set((existing[category] || []).map(name => name.trim().replace(/^@/, '').toLowerCase()))
    groups[category] = approved
      .filter(item => item.category === category && !seen.has(item.discord))
      .map(item => item.discord)
      .sort()
  }
  return groups
}

function init() {
  const root = document.getElementById('creditsList')
  const button = document.getElementById('expandCredits')
  const status = document.getElementById('creditStatus')
  const lists = Object.keys(descriptions).map(category => document.getElementById(category + 'List'))
  const existing = Object.fromEntries(lists.map(list => [
    list.parentElement.id, [...list.querySelectorAll('summary')].map(s => s.textContent),
  ]))
  function updateButton() {
    const allOpen = !root.querySelector('details:not([open])')
    button.querySelector('span').textContent = allOpen ? 'Collapse all' : 'Expand all'
  }
  button.hidden = false
  button.onclick = () => {
    const expand = !!root.querySelector('details:not([open])')
    for (const entry of root.querySelectorAll('details')) entry.open = expand
    updateButton()
  }
  root.addEventListener('toggle', updateButton, true)
  function render(rows, available) {
    const groups = creditGroups(rows, existing)
    const allOpen = !root.querySelector('details:not([open])')
    for (const list of lists) {
      const category = list.parentElement.id
      const old = new Map([...list.querySelectorAll('li[data-handle]')].map(li => [li.dataset.handle, li]))
      const names = groups[category]
      const present = new Set(names)
      for (const [handle, item] of old) if (!present.has(handle)) item.remove()
      for (const name of names) {
        if (old.has(name)) continue
        const li = document.createElement('li')
        li.dataset.handle = name
        const details = document.createElement('details')
        details.open = allOpen
        const title = document.createElement('summary')
        title.textContent = '@' + name
        const p = document.createElement('p')
        p.textContent = descriptions[category]
        details.append(title, p)
        li.append(details)
        list.append(li)
      }
      document.getElementById(category + 'Count').textContent = list.children.length
      const empty = list.parentElement.querySelector('.empty')
      if (empty) empty.hidden = !available || !!list.children.length
    }
    updateButton()
  }
  let loading = false
  async function refresh() {
    if (loading) return
    loading = true
    status.textContent = 'Loading approved names…'
    try {
      const response = await fetch('./api/credits', {
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw Error()
      const { credits } = await response.json()
      if (!Array.isArray(credits)) throw Error()
      render(credits, true)
      status.textContent = ''
    } catch {
      // Never retain an old approval after a failed refresh.
      render([], false)
      const retry = document.createElement('button')
      retry.textContent = 'Try again'
      retry.onclick = refresh
      status.replaceChildren('Could not load names from submissions. ', retry)
    } finally {
      loading = false
    }
  }
  refresh()
  window.addEventListener('pageshow', event => { if (event.persisted) refresh() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
}
if (typeof document !== 'undefined' && document.getElementById('creditsList')) init()
