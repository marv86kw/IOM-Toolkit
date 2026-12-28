// Shared input controls. Files stay in the tab and examples load only on request.
import { slots, grades, pixels, statsFrom, cardsFrom } from './pilot-read.js'
import { ores } from './tables.js'

const tips = {
  json: [
    'Game JSON',
    'Choose your game stats export for account bonuses. It leaves out your Archaeology build. An IOM Tools backup includes your saved build instead.',
  ],
  stats: [
    'Miner stats',
    'Open Archaeology and tap the bar chart. Include both columns, from Archaeology Level to Gold Crosshair Multi. Use the English panel.',
  ],
  cards: [
    'Archaeology cards',
    'Open Cards and use fixed order. Show the Archaeology heading and all 28 slots, including empty slots and the last row. Dirt I goes first.',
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
const sources = {
  json: [
    'Game JSON',
    'Bonuses or full backup',
    'M14 2H5v20h14V7l-5-5ZM14 2v5h5M10 11l-3 3 3 3m4-6 3 3-3 3',
  ],
  stats: ['Miner stats', 'Stats screenshot', 'M4 4v16h16M8 16v-5m5 5V5m5 11V8'],
  cards: ['Block cards', 'Cards screenshot', 'M3 3h7v8H3zM14 3h7v8h-7zM3 15h7v6H3zM14 15h7v6h-7z'],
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
    (key === 'json'
      ? '<small>Use the original .json file. You can also enter your build in My Game.</small>'
      : '<img alt="' +
        title +
        ' example from the game" src="./guide-' +
        key +
        '.webp"><small>Example detail · Upload a full, uncropped portrait screenshot.</small>')
  document.body.append(pop)
  pop.querySelector('button').onclick = () => pop.close()
  pop.addEventListener('close', () => pop.remove(), { once: true })
  pop.showModal()
}
export function helpButton(key) {
  return (
    '<button type="button" class="shot-help" data-guide="' +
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
  if (!profile.base) return 'Add your game JSON'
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
export function inputTiles(container, status, onFile, busy = () => {}) {
  container.innerHTML =
    Object.entries(sources)
      .map(
        ([key, [title, note, svg]]) =>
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
      .join('') + '<div role="status" class="intake-msg"></div>'
  const feedback = container.querySelector('.intake-msg')
  const picks = container.querySelectorAll('[data-pick]')
  let reading = false
  for (const el of picks) {
    const key = el.dataset.pick
    const card = el.parentElement
    el.querySelector('small').textContent = status[key] || sources[key][1]
    const accept =
      key === 'json' ? '.json,.txt,application/json,text/plain' : 'image/jpeg,image/png,image/webp'
    const read = async (file) => {
      if (!file || reading) return
      reading = true
      busy(true)
      for (const item of picks) item.disabled = true
      feedback.textContent = 'Reading on this device…'
      feedback.classList.remove('problem')
      try {
        const result =
          key === 'json'
            ? await readJSON(file)
            : (key === 'stats' ? statsFrom : cardsFrom)(await pixels(file))
        if (!el.isConnected) return
        feedback.textContent = ''
        await onFile(key, result)
      } catch (err) {
        feedback.classList.add('problem')
        feedback.textContent =
          err instanceof SyntaxError
            ? 'Choose the original game JSON or an IOM Tools backup.'
            : err.name === 'InvalidStateError'
              ? 'Choose a PNG, JPEG or WebP screenshot.'
              : err.message
      } finally {
        reading = false
        for (const item of picks) item.disabled = false
        busy(false)
      }
    }
    el.onclick = () => {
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
      e.preventDefault()
      card.classList.remove('drag')
      read(e.dataTransfer.files[0])
    }
  }
}
async function readJSON(file) {
  if (file.size > 5e6) throw Error('Choose a JSON file under 5 MB.')
  return file.text()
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
    el.onchange = () => {
      cards[key] = el.value === '' ? null : Number(el.value)
      paint()
      change()
    }
  }
}
