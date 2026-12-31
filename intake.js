import { extractTile } from './crop-ui.js'
import { imageTarget } from './paste.js'
// Shared input controls. Files stay in the tab and examples load only on request.
import { slots, grades, pixels, statsFrom, cardsFrom, infernalFrom } from './pilot-read.js'
import { ores, blockIDs } from './tables.js'
import { blockRange } from './engine.js'
import { external } from './profile.js'
import { diggyPassive } from './player.js'

// Shared by the import wizard, manual editor and test data review.
export function diggyFields(x, prefix = '') {
  const rank = (key) => {
    const [title, limit] = external[key]
    return `<label><span>${title}</span>
      <input type="number" name="${prefix + key}" inputmode="numeric" required min="0" max="${limit}"
        step="1" value="${Number(x[key] ?? 0)}"></label>`
  }
  return `<div class="diggy wide">
    <label class="toggle"><input type="checkbox" name="${prefix}diggyUnlocked" ${x.diggyUnlocked ? 'checked' : ''}>Diggy Diggy Hole unlocked</label>
    <div class="diggy-ranks" hidden>
      ${rank('diggyLevel')}${rank('diggyPotency')}
      <output class="wide" aria-live="polite"></output>
    </div>
  </div>`
}

export function bindDiggy(root, onChange) {
  const box = root.querySelector('.diggy')
  const ranks = box.querySelector('.diggy-ranks')
  const [unlocked, level, potency] = box.querySelectorAll('input')
  function refresh(event) {
    ranks.hidden = !unlocked.checked
    for (const input of [level, potency]) {
      if (ranks.hidden && !input.validity.valid) input.value = 0
      input.disabled = ranks.hidden
    }
    const x = {
      diggyUnlocked: Number(unlocked.checked),
      diggyLevel: level.valueAsNumber,
      diggyPotency: potency.valueAsNumber,
    }
    const valid = level.validity.valid && potency.validity.valid
    const percent = +(100 * diggyPassive(x)).toFixed(4)
    ranks.querySelector('output').textContent = valid ? 'Fragment gain +' + percent + '%' : '—'
    if (event && onChange) onChange(x)
  }
  box.oninput = refresh
  refresh()
}

// Saved profiles use zero for non-Founders. Only the numeric field is persisted.
export function founderField(value, prefix = '', imported = false) {
  const [title, max] = external.founder
  const on = value !== 0
  return `<div class="founder-entry wide">
    <label class="founder-toggle"><input type="checkbox" data-founder ${on ? 'checked' : ''}>Founder</label>
    <label ${on ? '' : 'hidden'}><span>${title}${imported ? ' <small class="imported">JSON</small>' : ''}</span>
      <input type="number" name="${prefix}founder" min="1" max="${max}" step="1"
        inputmode="numeric" required value="${Number.isFinite(value) ? value : ''}" ${on ? '' : 'disabled'}></label>
  </div>`
}

export function bindFounder(root) {
  const toggle = root.querySelector('[data-founder]')
  const tier = toggle.closest('.founder-entry').querySelector('input[type=number]')
  let previous = ''
  toggle.onchange = () => {
    if (!toggle.checked) previous = tier.validity.valid ? tier.value : ''
    tier.disabled = tier.closest('label').hidden = !toggle.checked
    tier.value = toggle.checked ? previous : '0'
    tier.dispatchEvent(new Event('input', { bubbles: true }))
    if (toggle.checked) tier.focus()
  }
}

export function guidedField(key, markup) {
  return `<div class="guided-field">${markup}${helpButton(key)}</div>`
}

export function speedField(id, value) {
  return `<div class="speed-entry">
    <div><label for="${id}">Speed Mod Pool</label>${helpButton('speed')}</div>
    <input id="${id}" type="number" inputmode="numeric" name="speed" min="0"
      max="${Number.MAX_SAFE_INTEGER}" step="1" required value="${Number(value)}"></div>`
}
const tips = {
  speed: [
    'Speed Mod Pool',
    'On the Digsite, look immediately left of Banked Seconds. Here the counter reads 4.65m. Enter 4650000.',
  ],
  json: [
    'Game JSON',
    'Export your stats in the game. The game copies them to your clipboard. Tap and hold in the text box, choose Paste, then tap Use JSON. On a computer, use Ctrl+V or ⌘V.',
  ],
  stats: [
    'Miner stats',
    'Open Archaeology and tap the bar chart. Include both columns, from Archaeology Level to Gold Crosshair Multi. Use the English panel.',
  ],
  chests: [
    'Mythic chests',
    'Open Relics → Summary. Enter the middle chest count, 120 here. Leave out Mythic relics that rolled from regular chests.',
  ],
  infernal: [
    'Total Infernal Cards',
    'Open Cards → Infernals. Include the heading and the total just below it. Here, enter 313 for all sets. The 78 below counts only Ore Cards.',
  ],
  cards: [
    'Archaeology cards',
    'In Cards, turn on “Show unowned and completed cards” and use fixed order. Include the Archaeology heading and all 28 slots, from Dirt I to the last row.',
  ],
  before: [
    'Before the dig',
    'On Digsite, close the stats panel. Include the fragment balances, XP and Banked Seconds. You can start mid-dig.',
  ],
  after: [
    'After the dig',
    'Use rabbit mode for about 20,000 banked seconds. Stop fast-forward and take the same view right away. Keep the same build and avoid purchases.',
  ],
}
const infernalSource = ['Infernals', 'All sets · optional', 'M12 2l8 11-8 9-8-9zM12 8l3 6-3 4-3-4z']
const sources = {
  stats: ['Miner stats', 'Stats screenshot', 'M4 4v16h16M8 16v-5m5 5V5m5 11V8'],
  cards: [
    'Block cards',
    'Show unowned and completed cards',
    'M3 3h7v8H3zM14 3h7v8h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  ],
}
export function example(key) {
  const [title, hint] = tips[key]
  const pop = document.createElement('dialog')
  pop.className = 'shot-guide'
  pop.setAttribute('aria-label', title)
  pop.innerHTML =
    '<div><h2>' +
    title +
    '</h2><button type="button" aria-label="Close example">×</button></div><p>' +
    hint +
    '</p>' +
    (key === 'infernal' || key === 'chests'
      ? `<span class="counter-example ${key}"><img src="./guide-${key}.webp" alt="${key === 'infernal' ? 'Total Infernal Cards is 313. Infernal Ore Cards Owned is 78.' : 'Relics summary with the middle Mythic chest counter showing 120'}"></span>`
      : key === 'speed'
        ? '<span class="speed-example"><img src="./guide-before.webp" alt="Speed Mod Pool at 4.65m, highlighted to the left of Banked Seconds"></span>'
        : key === 'json'
          ? '<small>The game export supplies account bonuses. To restore a full IOM Tools backup, choose Open file.</small>'
          : '<img alt="' +
            title +
            ' example from the game" src="./guide-' +
            key +
            '.webp"><small>Include the full game width. For PC screenshots, check the detected game window.</small>')
  document.body.append(pop)
  pop.querySelector('button').onclick = () => pop.close()
  pop.addEventListener('close', () => pop.remove(), { once: true })
  pop.showModal()
}
export function helpButton(key) {
  return (
    '<button type="button" class="shot-help" aria-haspopup="dialog" data-guide="' +
    key +
    '" aria-label="' +
    tips[key][0] +
    (key === 'json' ? ' help' : ' example') +
    '">?</button>'
  )
}
export function setupPrompt(profile, readerOnly = false) {
  if (readerOnly) return ''
  const full = profile.base?.kind === 'backup'
  if (!profile.base) return 'Paste your game JSON'
  if (!full && !profile.screen) return 'Add miner stats'
  if (!full && !profile.cards) return 'Add block cards'
  if ((profile.screen && !profile.checkedStats) || (profile.cards && !profile.verifiedCards))
    return 'Review your setup'
  return ''
}

if (typeof document !== 'undefined')
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-guide]')
    if (button) example(button.dataset.guide)
  })
// Only a user paste or an explicitly chosen file supplies JSON. No clipboard permissions.
export function jsonBox(id) {
  return (
    '<textarea id="' +
    id +
    '" aria-label="Paste game JSON" placeholder="Paste game JSON here" rows="2" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>'
  )
}
function jsonCard(ready) {
  return (
    '<div class="intake-card json-card' +
    (ready ? ' done' : '') +
    '">' +
    '<div class="json-title"><label for="gamePaste">Game JSON</label>' +
    helpButton('json') +
    '</div>' +
    '<small class="json-status" role="status"></small>' +
    jsonBox('gamePaste') +
    '<div class="json-actions"><button type="button" data-use-json disabled>Use JSON</button>' +
    '<button type="button" data-pick="json">Open file</button></div></div>'
  )
}

export function inputTiles(container, status, onFile, busy = () => {}) {
  const available = 'infernal' in status ? { ...sources, infernal: infernalSource } : sources
  container.innerHTML =
    jsonCard(status.json) +
    Object.entries(available)
      .map(
        ([key, [title, , svg]]) =>
          '<div class="intake-card' +
          (status[key] ? ' done' : '') +
          '">' +
          '<button type="button" class="intake-pick" data-pick="' +
          key +
          '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
          svg +
          '"/></svg>' +
          '<span><b>' +
          title +
          '</b><small></small></span><em>' +
          (status[key] ? 'Replace' : 'Upload') +
          '</em></button>' +
          helpButton(key) +
          '</div>',
      )
      .join('') +
    '<div role="status" class="intake-msg"></div>'
  const feedback = container.querySelector('.intake-msg')
  const picks = container.querySelectorAll('[data-pick]')
  const paste = container.querySelector('#gamePaste')
  const use = container.querySelector('[data-use-json]')
  const controls = [paste, ...picks]
  container.querySelector('.json-status').textContent = status.json || ''
  if (status.json) paste.placeholder = 'Paste new JSON to replace'
  // Keep the test-data reader independent from the My Game walkthrough.
  if (container.id === 'myUploads') {
    const next = ['json', 'stats', 'cards'].find((key) => !status[key])
    if (next) {
      const tile = container.querySelector('[data-pick="' + next + '"]').closest('.intake-card')
      tile.classList.add('next-source')
      tile.setAttribute('aria-current', 'step')
    }
    if (status.json) {
      const card = paste.closest('.json-card')
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className = 'quiet change-json'
      const fold = (collapsed) => {
        paste.hidden = use.parentElement.hidden = collapsed
        toggle.textContent = collapsed ? 'Replace' : 'Cancel'
        toggle.setAttribute('aria-expanded', String(!collapsed))
      }
      toggle.onclick = () => {
        if (!paste.hidden) {
          paste.value = ''
          paste.dispatchEvent(new Event('input'))
        }
        fold(!paste.hidden)
        if (!paste.hidden) paste.focus()
      }
      card.querySelector('.json-title').insertBefore(toggle, card.querySelector('.shot-help'))
      paste.addEventListener('input', () => {
        if (paste.value && paste.hidden) fold(false)
      })
      controls.push(toggle)
      fold(true)
    }
  }
  let reading = false
  function needsConfirmation() {
    if (!paste.value.trim()) return false
    feedback.classList.add('problem')
    feedback.textContent = 'Select Use JSON or clear the text box first.'
    paste.focus()
    return true
  }
  const sync = () => {
    use.disabled = reading || !paste.value.trim()
  }
  paste.oninput = () => {
    sync()
    paste.removeAttribute('aria-invalid')
    if (!reading) feedback.textContent = ''
  }
  for (const el of picks) {
    const key = el.dataset.pick
    const card = el.closest('.intake-card')
    if (key !== 'json') {
      const hint = available[key][1]
      el.querySelector('small').textContent =
        key === 'cards' && status[key] ? status[key] + ' · ' + hint : status[key] || hint
    }
    const accept =
      key === 'json' ? '.json,.txt,application/json,text/plain' : 'image/jpeg,image/png,image/webp'
    const read = async (file) => {
      if (!file || reading) return
      if (key !== 'json' && needsConfirmation()) return
      reading = true
      busy(true)
      sync()
      for (const item of controls) item.disabled = true
      feedback.textContent = 'Reading on this device…'
      feedback.classList.remove('problem')
      try {
        const crops = {}
        let result
        if (key === 'json') result=await readJSON(file)
        else {
          const pixels709 = await pixels(file)
          const scan = key === 'stats' ? statsFrom : key === 'infernal' ? infernalFrom : cardsFrom
          const capture = (field,...box) => {crops[field] = extractTile(pixels709,...box)}
          try {
            result = scan(pixels709, 'infernal' in status ? capture : undefined)
          } catch (error) {
            if (key !== 'infernal' || !crops.totalInf) throw error
            result = null
          }
        }
        if (!el.isConnected) return
        feedback.textContent = ''
        await onFile(key, result, crops)
        if (key === 'json') paste.value = ''
      } catch (err) {
        if (typeof file === 'string') paste.setAttribute('aria-invalid', 'true')
        feedback.classList.add('problem')
        feedback.textContent =
          err instanceof SyntaxError
            ? 'Invalid JSON. Paste the complete stats export from the game.'
            : err.name === 'InvalidStateError'
              ? 'Choose a PNG, JPEG or WebP screenshot.'
              : err.message
      } finally {
        reading = false
        for (const item of controls) item.disabled = false
        sync()
        busy(false)
      }
    }
    if (key === 'json') use.onclick = () => read(paste.value.trim())
    else imageTarget(el, available[key][0], (files) => read(files[0]))
    el.onclick = () => {
      if (key !== 'json' && needsConfirmation()) return
      const file = document.createElement('input')
      file.type = 'file'
      file.accept = accept
      file.onchange = () => read(file.files[0])
      file.click()
    }
    card.ondragover = (e) => {
      e.preventDefault()
      card.classList.add('drag')
    }
    card.ondragleave = () => card.classList.remove('drag')
    card.ondrop = (e) => {
      if (!e.dataTransfer.files.length) {
        card.classList.remove('drag')
        return
      }
      e.preventDefault()
      card.classList.remove('drag')
      read(e.dataTransfer.files[0])
    }
  }
}
async function readJSON(file) {
  if ((typeof file === 'string' ? file.length : file.size) > 5e6)
    throw Error('Use a stats export under 5 MB.')
  return typeof file === 'string' ? file : file.text()
}

export const archCount = (cards) => Object.values(cards).filter((v) => v === 4).length
export function setCardTotal(next, value, info) {
  const count = archCount(next.cards)
  next.totalInfChecked = value !== ''
  next.from = next.from.filter((key) => key !== 'totalInf')
  if (next.totalInfChecked) info.manual.add('totalInf')
  else info.manual.delete('totalInf')
  info.defer = !next.totalInfChecked && count > 0
  // Keep the draft valid while the wizard works. Never save this lower bound.
  next.ext.totalInf = info.defer ? count : Number(value)
}

// Null means the reader was unsure. A confirmed empty slot is zero.
export function cardReview(container, cards, change) {
  container.innerHTML =
    '<p class="card-note">Check all 28 slots. Choose a grade for each question mark.</p>' +
    '<p class="card-key">– None · S Standard · G Gilded · P Polychrome · I Infernal</p><div class="check-cards"><small>Family</small>' +
    [1, 2, 3, 4].map((i) => '<small>Tier ' + i + '</small>').join('') +
    slots
      .map((key, i) => {
        const family = ores[Math.floor(i / 4)]
        return (
          (i % 4 ? '' : '<span>' + family + '</span>') +
          '<label class="grade-choice"><span aria-hidden="true"></span><select aria-label="' +
          family +
          ' ' +
          ((i % 4) + 1) +
          '" data-card="' +
          key +
          '"><option value="">?</option>' +
          grades.map((g, j) => '<option value="' + j + '">' + g + '</option>').join('') +
          '</select></label>'
        )
      })
      .join('') +
    '</div>'
  for (const el of container.querySelectorAll('[data-card]')) {
    const key = el.dataset.card
    const paint = () => {
      el.value = cards[key] ?? ''
      el.title = el.selectedOptions[0].text
      el.parentElement.dataset.grade = el.value
      el.previousElementSibling.textContent =
        el.value === '' ? '?' : el.value === '0' ? '–' : el.title[0]
    }
    paint()
    el.oninput = el.onchange = () => {
      if (String(cards[key] ?? '') === el.value) return
      cards[key] = el.value === '' ? null : Number(el.value)
      paint()
      change()
    }
  }
}

// A previous ascension can leave the player with a card above today's record.
// Keep that grade editable. A global Infernal total alone proves no Arch unlock.
export function gradeLimit(key, asc, record, unlocked, owned = 0) {
  if (asc === null) return unlocked ? 4 : 3
  const start = blockRange(blockIDs.indexOf(key), asc)?.[0]
  if (!start) return 0
  if (record && record < start && !owned) return 0
  return asc && unlocked ? 4 : 3
}
export function limitCards(root, asc, record, unlocked, owned) {
  for (const el of root.querySelectorAll('[data-card],select[name^="cards."]')) {
    const key = el.dataset.card || el.name.slice(6)
    const max = gradeLimit(key, asc, record, unlocked, owned[key])
    for (const option of el.options) {
      option.hidden = option.disabled = Number(option.value) > max && !option.selected
    }
  }
}
