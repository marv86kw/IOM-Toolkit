import { clearHidden, scanScope } from './upgrade-reader.js'
import { extraScans, extrasMarkup } from './review-ui.js'
import { minimumAscension, resetProgress } from './joint.js'
import {
  archCount,
  setCardTotal,
  limitCards,
  inputTiles,
  cardReview,
  speedField,
  diggyFields,
  bindDiggy,
  bindFounder,
  founderField,
  guidedField,
  helpButton,
} from './intake.js'
import { offerCrops } from './crop-ui.js'
import { setup } from './setup.js'
import { available } from './infer.js'
import { names, blockIDs, ores, upgrades, requiredStage } from './tables.js'
import { external, components, validate, blank, demo, parseSave, withObelisk } from './profile.js'
import { player, budget, caps, upCap, obeliskMinimum } from './player.js'

const levels = ['None', 'Standard', 'Gilded', 'Polychrome', 'Infernal']
const mainKeys = ['level', 'record', 'asc', 'speed']
const label = (text, tag) =>
  '<span>' + text + (tag ? ' <small class="imported">JSON</small>' : '') + '</span>'
function field(key, title, v, max, min = 0, step = '1', tag = false) {
  return (
    '<label>' +
    label(title, tag) +
    '<input type="number" inputmode="' +
    (step === '1' ? 'numeric' : 'decimal') +
    '" required name="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    Number(v) +
    '"></label>'
  )
}
function select(key, title, v, options, tag = false) {
  return (
    '<label>' +
    label(title, tag) +
    '<select name="' +
    key +
    '">' +
    options
      .map(
        (s, i) =>
          '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + s + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
const group = (title, body, open = false) =>
  '<details ' +
  (open ? 'open' : '') +
  '><summary>' +
  title +
  '</summary><div class="inputs">' +
  body +
  '</div></details>'
const upgradeTitle = (i) =>
  upgrades[i][0]
    .replace(/\bExp\b\.?/g, 'XP')
    .replace(/\bSta\b/g, 'Stamina')
    .replace(/\bDmg\b/g, 'Damage')
    .replaceAll('/', ' / ')
    .replaceAll('&', ' &amp; ')

export function upgradeRowsFor(profile, before) {
  const all = available(profile)
  const check = all.filter((id) => profile.pending?.includes(id))
  const left = all.filter((id) => (profile.up[id] ?? 0) < upCap(profile, id))
  const changed = all.filter((id) =>
    (profile.up[id] ?? 0) !== (before.up[id] ?? 0) ||
    (!!before.pending?.includes(id) && !check.includes(id)))
  return { all, check, left, changed }
}

export function matchesUpgrade(id, query) {
  const normal = (s) => s.toLowerCase()
    .replace(/\b(?:experience|exp)\b/g, 'xp')
    .replace(/\bsta\b/g, 'stamina')
    .replace(/\bdmg\b/g, 'damage')
    .replace(/\bpenetration\b/g, 'pen')
    .replace(/\bfragments?\b/g, 'frag')
    .replace(/\bcritical\b/g, 'crit')
  const name = normal(upgrades[id][0])
  return normal(query).split(/[^a-z0-9]+/).every((part) =>
    /^\d+$/.test(part) ? +part === +id : name.includes(part))
}

function upgradeRow(i, profile) {
  const title = upgradeTitle(i)
  const cap = upCap(profile, i)
  const control = (kind, text, action) =>
    `<button type="button" data-rank="${kind}" aria-label="${action} ${title} #${i}">${text}</button>`
  return `<div class="upgrade-row" data-upgrade="${i}">
    <label for="rank-${i}"><span>${title}</span>
      <small>#${i} · Cap <b>${cap}</b><em></em></small>
    </label>
    <div class="rank-steps">
      ${control('decrease','−','Decrease')}
      <input type="number" id="rank-${i}" name="up.${i}" required inputmode="numeric" min="0" max="${cap}" step="1" value="${profile.up[i] ?? 0}">
      ${control('increase','+','Increase')}
      ${control('max','Max','Max out')}
      ${control('confirm','Keep','Confirm')}
    </div>
  </div>`
}

// Visiting My Game and explicitly choosing Import have different intents.
export function startView(profile, openImport = false) {
  return profile.source === 'Example' || openImport ? 'import' : 'edit'
}
export function editor(
  form,
  initial,
  save,
  restore,
  exportData,
  notify,
  modal,
  header,
  openImport = false,
  warning = '',
) {
  form.replaceChildren()
  const hasInfernal = (cards) => Object.values(cards).includes(4)
  const access = (id, on) =>
    '<label class="access-toggle"><input type="checkbox" id="' +
    id +
    '" ' +
    (on ? 'checked' : '') +
    '>Infernal Arch cards unlocked</label>'
  function ownedCards(current) {
    return Object.fromEntries(
      blockIDs.map((key) => [
        key,
        current[key] || info.originalCards?.[key] || info.prior?.cards[key] || 0,
      ]),
    )
  }
  function syncCards() {
    let changed = false
    for (const el of form.querySelectorAll('select[name^="cards."]')) {
      const key = el.name.slice(6)
      if (el.value === '' || (p.cards[key] ?? 0) === +el.value) continue
      p.cards[key] = +el.value
      changed = true
    }
    if (changed) {
      reviewedStats = false
      if (p.source === 'Example') p.source = 'Manual'
      const input = form.elements['ext.totalInf']
      if (info.defer || (!p.ext.totalInf && !p.totalInfChecked && hasInfernal(p.cards))) {
        setCardTotal(p, '', info)
        input.value = ''
        const tip = form.querySelector('#draftTip')
        tip.hidden = false
        tip.textContent = info.defer
          ? 'Enter Total Infernal Cards or review miner stats.'
          : 'Tap Save game to keep your changes.'
        input.required = false
      }
      refreshCards()
    }
  }
  function refreshCards() {
    const input = form.querySelector('#infernalAccess')
    input.closest('label').hidden = !p.asc
    input.checked = !!(p.infernalArch || hasInfernal(p.cards))
    input.disabled = hasInfernal(p.cards)
    limitCards(
      form,
      p.asc,
      stats?.record || (info.prior || p.record > 1 ? p.record : null),
      input.checked,
      ownedCards(p.cards),
    )
  }
  // Never mix demonstration bonuses into a player's first import.
  let p = initial.source === 'Example' ? blank() : structuredClone(initial)
  const existing = initial.source !== 'Example'
  const original = { up: { ...p.up }, pending: p.pending?.slice() }
  function warn(message) {
    warning = message
    const box = form.querySelector('#saveIssue')
    box.textContent = message
    box.hidden = !message
  }
  function imports(prior = null) {
    return { prior, rows: {}, originalRows: {}, before: {}, manual: new Set(), defer: false }
  }
  let info = imports(existing ? structuredClone(initial) : null)
  function setTier(next, tier, restart = false) {
    if (next.asc === tier && !restart) return
    const hasProgress = info.prior || Object.keys(next.up).length
    if (hasProgress) {
      const speed = next.speed
      resetProgress(next, tier)
      if (info.manual.has('speed')) next.speed = speed
      if (stats?.level) next.level = stats.level
      if (stats?.record) next.record = stats.record
      info.rows = {}
      delete info.coverage
      info.before = {}
      info.originalRows = {}
      info.prior = null
      info.reset = true
    }
    next.asc = tier
  }
  let receivedJSON = false
  // One draft and one set of form controls serve both paths. Switching to
  // import is reversible and must never reset a partly edited build.
  let view = startView(initial, openImport)
  let filter = 'left',
    stats = null,
    scannedCards = false,
    reviewedStats = false
  function setView(next, focus = true) {
    const was = form.dataset.view
    view = next
    form.dataset.view = view
    const editing = view === 'edit'
    const importing = view === 'import'
    const $ = (id) => form.querySelector('#' + id)
    $('wizardPanel').hidden = editing
    $('sources').hidden = !importing
    $('gameFields').hidden = !editing
    $('accountFields').hidden = importing
    $('accountFields').querySelector('summary').hidden = !editing
    if (!editing || was !== 'edit') $('accountFields').open = !editing
    $('cardFields').hidden = !editing
    $('profileActions').hidden = !editing
    const step = $(importing ? 'wizardSources' : 'wizardBonuses')
    $(importing ? 'wizardBonuses' : 'wizardSources').removeAttribute('aria-current')
    step.setAttribute('aria-current', 'step')
    $('importTitleMain').textContent = importing ? 'Import game data' : 'Account bonuses'
    $('cancel').hidden = !editing
    $('openFields').hidden = !importing
    $('backFiles').hidden = view !== 'bonuses'
    $('nextStep').hidden = !importing
    $('readStats').hidden = view !== 'bonuses'
    $('readStats').textContent = stats ? 'Review stats →' : 'Enter stats →'
    $('saveBuild').hidden = !editing
    $('statusNote').hidden = !editing
    $('pendingReview').hidden = !stats || reviewedStats
    // Level and record constrain upgrade scans. Keep them next to the
    // screenshots while importing and at the very top when editing.
    const basics = $('buildBasics')
    const cards = form.querySelector('.card-corrections')
    if (editing) {
      $('allocation').prepend(basics)
      $('cardFields').querySelector('summary').after(cards)
    } else {
      $('myUploads').after(cards, basics)
    }
    if (focus) {
      const heading = $(editing ? 'profileHeading' : 'importTitleMain')
      heading.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }
  function showFields() {
    setView('edit')
  }
  function reveal(input) {
    if (input.id === 'gamePaste') setView('import', false)
    else if (input.closest('#gameFields,#cardFields')) setView('edit', false)
    else if (view === 'import' && input.closest('#accountFields')) setView('bonuses', false)
    else if (view === 'bonuses' && input.closest('#buildBasics')) setView('import', false)
    if (input.closest('#groups')) {
      filter = 'all'
      form.querySelector('#searchUpgrades').value = ''
      showUpgrades()
    }
    for (let el = input; el && el !== form; el = el.parentElement)
      if (el.tagName === 'DETAILS') el.open = true
    input.scrollIntoView({ block: 'center' })
    input.focus({ preventScroll: true })
  }
  function readyForReview(saving = false) {
    const paste = form.querySelector('#gamePaste')
    if (paste.value.trim()) {
      notify('Use the pasted JSON or clear it first.')
      reveal(paste)
      return false
    }
    syncCards()
    const invalid = form.querySelector(saving ? ':invalid' : '#buildBasics :invalid, #accountFields :invalid')
    if (!invalid) return true
    reveal(invalid)
    invalid.reportValidity()
    return false
  }
  function readFile(key, value, crops={}) {
    if (key === 'json') {
      const next = parseSave(value, p)
      form.querySelector('#gamePaste').value = ''
      if (next.source === 'Backup' || next.source === 'Archaeology') {
        modal(
          'Use this build?',
          '<p>Level ' +
            next.level +
            ' · Stage ' +
            next.record +
            ' · Ascension ' +
            next.asc +
            '</p>' +
            '<p>This replaces your draft, including cards and upgrades. Save game to keep it.</p>' +
            '<button class="primary full" id="takeBackup">Use this build</button>',
        )
        document.getElementById('takeBackup').onclick = () => {
          document.getElementById('dialog').close()
          info = imports(structuredClone(next))
          stats = null
          receivedJSON = false
          scannedCards = false
          reviewedStats = false
          view = 'edit'
          updateDraft(next)
          setView('edit')
        }
        return
      }
      if (next.from.includes('totalInf')) {
        info.defer = false
        info.manual.delete('totalInf')
      }
      receivedJSON = true
      reviewedStats = false
      updateDraft(next)
    } else if (key === 'infernal') {
      modal(
        'Check Total Infernal Cards',
        (value === null
          ? '<p>We found the total but couldn’t read the digits. Enter the number under Infernal Card Bonuses. '
          : '<p>Compare this number with the line under Infernal Card Bonuses. It includes every card set. ') +
          helpButton('infernal') +
          '</p>' +
          '<label>All sets<input type="number" required inputmode="numeric" min="' +
          archCount(p.cards) +
          '" max="100000" id="confirmTotal" value="' +
          (value ?? '') +
          '"></label>' +
          '<p class="sub">Archaeology Infernals in this build · ' +
          archCount(p.cards) +
          '</p>' +
          '<button class="primary full" id="applyTotal" type="button">Use total</button>',
      )
      const totalInput = document.getElementById('confirmTotal')
      const offer = offerCrops(document.getElementById('applyTotal'))
      totalInput.oninput = () => offer(totalInput.validity.valid ? [{kind:'total',key:'totalInf',before:value,after:totalInput.valueAsNumber,pixels:crops.totalInf}] : [])
      document.getElementById('applyTotal').onclick = () => {
        const input = document.getElementById('confirmTotal')
        if (!input.reportValidity()) return
        if (p.source === 'Example') p = blank()
        setCardTotal(p, input.value, info)
        reviewedStats = false
        document.getElementById('dialog').close()
        updateDraft(p)
        form.querySelector('#editCards').scrollIntoView({ block: 'nearest' })
      }
    } else if (key === 'stats') {
      info.statTiles = crops
      info.statScan = structuredClone(value)
      stats = value
      reviewedStats = false
      const next = p.source === 'Example' ? blank() : structuredClone(p)
      setTier(
        next,
        Math.max(next.asc, minimumAscension(next.cards, stats)),
        value.level > 0 && value.level < info.prior?.level,
      )
      if (value.level) next.level = value.level
      if (value.record) next.record = value.record
      updateDraft(next)
    } else {
      reviewCards(value,false,crops)
    }
  }
  function updateDraft(next) {
    if (info.coverage?.applied && info.coverage.scope !== scanScope(next))
      clearHidden(next, info)
    p = next
    filter = ''
    render()
  }
  function reviewCards(scan, editing = false, crops={}) {
    const originalCards = editing ? info.originalCards : structuredClone(scan)
    const next = p.source === 'Example' ? blank() : structuredClone(p)
    modal(
      'Check block cards',
      '<div class="inputs">' +
        select('cardAsc', 'Ascension', next.asc, ['None', 'I', 'II']) +
        guidedField(
          'infernal',
          '<label id="countBox"><span>Total Infernal Cards</span><input type="number" inputmode="numeric" min="0" max="100000" id="allCards"></label>',
        ) +
        '</div>' +
        access(
          'reviewInfernal',
          next.infernalArch || hasInfernal(scan) || hasInfernal(next.cards),
        ) +
        '<p class="sub" id="cardTotalHint"></p>' +
        '<label class="access-toggle"><input type="checkbox" id="earlierCards">I own cards from a higher stage</label>' +
        '<div id="verifyGrid"></div><div class="card-apply"><p class="sub" id="cardHint" role="status"></p><button type="button" class="primary full" id="applyGrid">Apply cards</button></div>',
    )
    const box = document.getElementById('verifyGrid')
    const offer = offerCrops(box.nextElementSibling)
    const asc = document.querySelector('[name="cardAsc"]')
    const total = document.getElementById('allCards')
    const hint = document.getElementById('cardHint')
    const apply = document.getElementById('applyGrid')
    total.value =
      info.defer || (!next.totalInfChecked && !next.ext.totalInf) ? '' : next.ext.totalInf
    total.placeholder = 'All sets'
    const earlier = document.getElementById('earlierCards')
    earlier.onchange = check
    const owned = ownedCards(next.cards)
    for (const [key, grade] of Object.entries(originalCards || {})) if (grade) owned[key] = grade
    let edited = false
    const minimum = () => minimumAscension(scan, stats)
    asc.value = Math.max(next.asc, minimum())
    const unlock = document.getElementById('reviewInfernal')
    unlock.onchange = check
    function check() {
      unlock.closest('label').hidden = !+asc.value
      unlock.disabled = hasInfernal(scan)
      if (unlock.disabled) unlock.checked = true
      const record = stats?.record || (info.prior || next.record > 1 ? next.record : null)
      earlier.closest('label').hidden = !record
      limitCards(box, +asc.value, earlier.checked ? null : record, unlock.checked, owned)
      if(!editing)offer(Object.entries(scan).map(([key,after])=>({kind:'card',key,before:originalCards[key],after,pixels:crops[key]})))
      const count = archCount(scan)
      const missing = Object.values(scan).filter((v) => v === null).length
      const required = minimum()
      document.getElementById('cardTotalHint').textContent =
        'Archaeology Infernals · ' +
        count +
        '. For the total across all sets, open Cards → Infernals.'
      const message = missing
        ? 'Choose a grade for ' + missing + ' unread slots.'
        : +asc.value < required
          ? 'Choose Ascension ' + (required === 2 ? 'II' : 'I') + ' or check the grades.'
          : !total.validity.valid || (total.value !== '' && +total.value < count)
            ? 'Open Infernals and enter Total Infernal Cards across all sets. The grid shows ' +
              count +
              ' in Archaeology.'
            : ''
      apply.disabled = !!message
      hint.textContent =
        message ||
        (count && !total.value
          ? 'Add an Infernals screenshot after applying, enter the total here or review miner stats.'
          : 'Apply to your draft, then tap Save game to keep these grades.')
    }
    cardReview(box, scan, check)
    total.oninput = () => {
      edited = true
      check()
    }
    asc.onchange = check
    check()
    apply.onclick = () => {
      for (const el of box.querySelectorAll('[data-card]'))
        scan[el.dataset.card] = el.value === '' ? null : +el.value
      check()
      if (apply.disabled) return
      setTier(next, +asc.value)
      next.cards = scan
      next.infernalArch = Boolean(+asc.value && unlock.checked)
      if (!editing) info.originalCards = originalCards
      if (edited || !total.value || +total.value !== next.ext.totalInf)
        setCardTotal(next, total.value, info)
      if (!editing) scannedCards = true
      info.cardsEdited = true
      reviewedStats = false
      document.getElementById('dialog').close()
      updateDraft(next)
      form.querySelector('#editCards').scrollIntoView({ block: 'nearest' })
    }
  }
  function bindReviewLink() {
    const link = document.querySelector('#hero .review-link')
    if (link) link.onclick = (e) => {
      e.preventDefault()
      setView('edit')
      filter = 'check'
      form.querySelector('#searchUpgrades').value = ''
      showUpgrades()
      form.querySelector('#upgradeHead').scrollIntoView({ block: 'start' })
    }
  }
  function render() {
    p = withObelisk(p)
    header(p)
    const pendingPaste = form.querySelector('#gamePaste')?.value || ''
    const open = new Set(
      [...form.querySelectorAll('details[open]')].map(
        (t) => t.querySelector('summary').textContent,
      ),
    )
    const previousQuery = form.querySelector('#searchUpgrades')?.value || ''
    const cap = caps(p)
    const extFields = (keys) =>
      keys
        .map((k) => {
          const [name, max, min] = external[k],
            val = p.ext[k],
            tag = p.from.includes(k)
          if (k === 'obelisk')
            return field(
              'ext.' + k,
              name,
              val,
              max,
              obeliskMinimum(p.asc),
              '1',
              tag && p.priorObelisk === undefined,
            )
          if (k === 'ob38Claim' || k === 'ob66Claim')
            return select('ext.' + k, name, val, ['Auto', 'Claimed', 'Unclaimed'])
          if (k === 'ability') return select('ext.' + k, name, val, levels, tag)
          if (max === 1) return select('ext.' + k, name, val, ['Off', 'On'], tag)
          if (k === 'dino')
            return field('ext.' + k, 'Dino rank · idol caps', val, max, min, '1', tag)
          return field(
            'ext.' + k,
            name,
            val,
            max,
            min,
            ['abilityPct', 'infernalMulti'].includes(k) ? 'any' : '1',
            tag,
          )
        })
        .join('')
    // Expose missing inputs on partial exports. Keep imported values editable.
    const other = [
      'axolotl',
      'dino',
      'bonker',
      'avada',
      'infernalMulti',
      'arcanaInfernal',
      'lynx',
      'kromak',
      'gilded',
      'quest22',
    ]
    const missing = other.filter((k) => !p.from.includes(k))
    const imported = other.filter((k) => p.from.includes(k))
    const toggle = (k) =>
      '<label class="toggle"><input type="checkbox" name="ext.' +
      k +
      '" ' +
      (p.ext[k] ? 'checked' : '') +
      '>' +
      external[k][0] +
      '</label>'
    const cards = [1, 2, 3, 4]
      .filter((t) => t < 4 || p.asc === 2)
      .map((t) =>
        group(
          'Tier ' + t + ' cards',
          blockIDs
            .filter((id, i) => id.endsWith(String(t)) && (p.asc || i % 7 !== 6))
            .map((id) =>
              select('cards.' + id, ores[blockIDs.indexOf(id) % 7], p.cards[id] || 0, levels),
            )
            .join(''),
        ),
      )
      .join('')
    const upgradesFor = (start, end) =>
      Object.keys(upgrades)
        .filter((i) => +i >= start && +i <= end && upCap(p, i) > 0)
        .map((i) => upgradeRow(i, p))
        .join('')
    const points = names.map((name, i) => {
      if (!cap[i]) return ''
      const title = name === 'Intelligence' ? 'Intellect' : name
      return `<div class="point-row">
        <label for="point-${i}">${title}<span aria-hidden="true"><i></i></span></label>
        <button type="button" data-step="down" aria-label="Decrease ${title}">−</button>
        <div><input type="number" id="point-${i}" inputmode="numeric" name="stats.${i}" min="0" max="${cap[i]}" step="1" required value="${Number(p.stats[i])}"><small></small></div>
        <button type="button" data-step="up" aria-label="Increase ${title}">+</button>
      </div>`
    }).join('')
    form.innerHTML =
      '<p class="held-stat" role="alert" id="saveIssue" hidden></p>' +
      '<section class="panel edit import-panel" id="wizardPanel">' +
      '<ol class="import-path" aria-label="Game setup"><li id="wizardSources">1. Import</li><li id="wizardBonuses">2. Bonuses</li><li>3. Review</li></ol>' +
      '<h2 id="importTitleMain" tabindex="-1"></h2>' +
      '<div id="sources">' +
      '<div class="intake-tiles" id="myUploads"></div>' +
      '<div class="card-corrections"><button type="button" class="outlined" id="editCards">Edit card grades</button>' +
      '<p class="intake-lead" id="draftTip" role="status"></p></div>' +
      '<div id="buildBasics"><div class="inputs basics">' +
      field('level', 'Arch level', p.level, 999, 1) +
      field('record', 'Highest stage', p.record, 999, 1) +
      select('asc', 'Ascension', p.asc, ['None', 'I', 'II']) +
      '</div><div id="rankAlert" class="held-stat" hidden><span></span> <button type="button" class="quiet">Clear locked ranks</button></div>' +
      (info.reset
        ? '<p class="held-stat">Level or Ascension changed · check points and Speed Mod Pool again.</p>'
        : '') +
      '</div>' + extrasMarkup +
      '</div></section>' +
      '<div id="gameFields">' +
      '<section id="allocation" class="panel edit">' +
      '<div class="head"><h2 id="profileHeading" tabindex="-1">Stat points</h2><span id="used" role="status"></span></div>' +
      '<div id="pointRows">' + points + '</div>' +
      '<div id="minerReadout"><div>XP gain<b data-miner="xp"></b></div><div>Fragment gain<b data-miner="frag"></b></div><div>Super crit<b aria-label="Super crit chance" data-miner="superCrit"></b></div></div>' +
      '<label class="access-toggle"><input type="checkbox" id="capUpgrade">2× XP and +5 to all stat caps</label>' +
      '<p class="sub" id="capNote" role="status"></p>' +
      '<button type="button" class="outlined full" id="pendingReview">Review imported stats</button>' +
      '</section>' +
      '<section class="panel edit" id="upgradePanel">' +
      '<div class="head" id="upgradeHead"><h2>Upgrades</h2><span class="sub" id="upgradeCount" role="status"></span></div>' +
      '<div class="filterbar"><select aria-label="Show upgrades" id="filter"></select><input type="search" id="searchUpgrades" aria-label="Search upgrades" placeholder="Search upgrades"></div>' +
      '<div id="groups">' +
      group('Gems & abilities', upgradesFor(3, 8)) +
      group('Upgrades 9–25', upgradesFor(9, 25)) +
      group('Upgrades 26–40', upgradesFor(26, 40)) +
      group('Upgrades 41–55', upgradesFor(41, 55)) +
      '<p id="noUpgrades" class="sub" hidden></p></div>' +
      '<button type="button" class="quiet" id="max">Max all available upgrades</button></section></div>' +
      '<details class="panel edit" id="cardFields"><summary>Block cards</summary>' +
      access('infernalAccess', p.infernalArch) +
      cards +
      '</details>' +
      '<details class="panel edit" id="accountFields"><summary>Bonuses, idols &amp; Speed Mod Pool</summary>' +
      '<div class="manual-entry"><div class="head"><h3>Account bonuses</h3><span class="fill-label">Manual fill</span></div><p class="sub">Use the middle chest counter in Relics → Summary. Leave out Mythic rolls from regular chests.</p>' +
      '<div class="inputs basics">' +
      founderField(p.ext.founder, 'ext.', p.from.includes('founder')) +
      guidedField('chests', extFields(['chests'])) +
      guidedField('infernal', extFields(['totalInf'])) +
      speedField('profileSpeed', p.speed) +
      extFields(['ability', 'abilityPct']) +
      '</div><p class="sub bonus-tip" id="abilityTip">Use the reduction on the Arch Ability Misc card. For −18.10%, enter 18.10.</p><div class="bonus-options">' +
      ['archBundle', 'ascBundle', 'dc14', 'dc17', 'bh29'].map(toggle).join('') +
      diggyFields(p.ext, 'ext.') +
      '</div></div>' +
      '<div class="manual-entry"><h3>Idols &amp; Obelisk</h3><div class="inputs basics">' +
      extFields(['hestia', 'hades', 'obelisk', 'ob38Claim', 'ob66Claim', 'geoduck']) +
      '</div><p class="sub" id="obNote"></p></div>' +
      (missing.length
        ? '<div class="manual-entry"><div class="head"><h3>Other bonuses</h3><span class="fill-label">Manual fill</span></div><div class="inputs basics">' +
          extFields(missing) +
          '</div>' +
          (missing.some((k) => k === 'axolotl' || k === 'dino')
            ? '<p class="sub bonus-tip">−1 means locked for pet ranks.</p>'
            : '') +
          (missing.includes('infernalMulti')
            ? '<p class="sub bonus-tip">Set the external multiplier to 0 to calculate it from the individual bonuses, including Arcana and Black Hole 29.</p>'
            : '') +
          '</div>'
        : '') +
      (imported.length
        ? group(
            'From JSON · ' + imported.length,
            extFields(imported) +
              (imported.includes('infernalMulti')
                ? '<p class="sub wide">The imported multiplier already includes external bonuses. Editing a component such as Arcana or Black Hole 29 switches to the calculated total.</p>'
                : ''),
          )
        : '') +
      '</details>' +
      '<section id="profileActions" class="panel edit">' +
      '<div class="head"><h3>Profile</h3><button type="button" class="quiet" id="backup">Export JSON</button></div>' +
      '<p class="sub">Saves stay in this browser. Export a backup to move your build to another device.</p>' +
      '<div><button type="button" id="fresh" class="quiet">New profile</button><button type="button" id="example" class="quiet">Load example</button></div></section>' +
      '<div class="bottom" id="gameActions">' +
      '<small id="statusNote" role="status"></small>' +
      '<button type="button" id="cancel" class="quiet">Cancel</button>' +
      '<button type="button" id="openFields" class="quiet">' + (existing ? 'Edit build' : 'Enter manually') + '</button>' +
      '<button type="button" id="backFiles" class="quiet">Back</button>' +
      '<button type="button" id="nextStep" class="primary">Next · Bonuses</button>' +
      '<button type="button" class="primary" id="readStats">Review stats →</button>' +
      '<button type="submit" id="saveBuild" class="primary">Save game</button></div>'
    warn(warning)
    form.querySelector('#pointRows').onclick = (e) => {
      const control = e.target.closest('[data-step]')
      if (!control || control.disabled) return
      const input = control.closest('.point-row').querySelector('input')
      if (control.dataset.step === 'up') input.stepUp()
      else input.stepDown()
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    form.querySelector('#openFields').onclick = () => {
      if (form.querySelector('#gamePaste').value.trim()) return readyForReview()
      showFields()
    }
    form.querySelector('#nextStep').onclick = () => {
      if (readyForReview()) setView('bonuses')
    }
    form.querySelector('#backFiles').onclick = () => setView('import')
    form.querySelector('#pendingReview').onclick = () => form.querySelector('#readStats').click()
    bindReviewLink()
    form.querySelector('#infernalAccess').onchange = (e) => {
      p.infernalArch = e.target.checked
      refreshCards()
      update()
    }
    // Edit the existing rank so imports, filters and manual corrections share one value.
    form.querySelector('#capUpgrade').onchange = (e) => {
      const rank = form.elements['up.45']
      rank.value = e.target.checked ? '1' : '0'
      rank.dispatchEvent(new Event('input', { bubbles: true }))
      rank.dispatchEvent(new Event('change', { bubbles: true }))
    }
    refreshCards()
    form.querySelector('#rankAlert button').onclick = () => {
      for (const k of lockedRanks()) {
        delete p.up[k]
        delete info.rows[k]
        delete info.originalRows[k]
        delete info.before[k]
      }
      if (p.pending) p.pending = p.pending.filter((k) => available(p).includes(k))
      if (info.coverage) info.coverage.complete = false
      render()
    }
    extraScans(form, p, info, modal, () => {
      reviewedStats = false
      render()
    })
    if (info.defer || (!p.ext.totalInf && !p.totalInfChecked && !p.from.includes('totalInf'))) {
      const t = form.elements['ext.totalInf']
      t.defaultValue = t.value = ''
      t.required = false
      t.placeholder = info.defer ? 'Enter total or review stats' : 'Optional'
    }
    bindFounder(form)
    bindDiggy(form, (values) => Object.assign(p.ext, values))
    const mark = (name, text, style = 'fill-label') => {
      const badge = document.createElement('small')
      badge.className = style
      badge.textContent = text
      form.elements[name].closest('label').querySelector('span').append(' ', badge)
    }
    for (const k of ['hestia', 'hades', 'obelisk', 'geoduck'])
      if (!p.from.includes(k)) mark('ext.' + k, 'Manual fill')
    for (const k of ['ob38Claim', 'ob66Claim']) mark('ext.' + k, 'Manual fill')
    for (const k of ['level', 'record'])
      if (stats?.[k] && info.statScan?.[k] === p[k]) mark(k, 'Scan', 'imported')
    const backup = p.source === 'Backup' || p.source === 'Archaeology'
    const changedCards = info.cardsEdited || info.manual.has('totalInf')
    form.querySelector('#editCards').onclick = () => {
      syncCards()
      reviewCards(Object.fromEntries(blockIDs.map((id) => [id, p.cards[id] ?? 0])), true)
    }
    const tip = form.querySelector('#draftTip')
    tip.textContent = info.defer
      ? 'Enter Total Infernal Cards, upload Infernals or review miner stats before saving.'
      : changedCards
        ? 'Card changes are in your draft. Tap Save game to keep them.'
        : backup
          ? 'Backup loaded'
          : ''
    tip.hidden = !tip.textContent
    inputTiles(
      form.querySelector('#myUploads'),
      {
        json: backup
          ? 'Backup loaded'
          : p.from.length
            ? p.from.length + ' bonuses read'
            : p.source === 'Progress'
              ? 'Progress loaded'
              : '',
        stats: stats ? Object.keys(stats).length + ' values read' : backup && 'In backup',
        infernal:
          !info.defer && (p.totalInfChecked || p.ext.totalInf)
            ? p.ext.totalInf + ' across all sets'
            : '',
        cards: scannedCards ? '28 grades checked' : backup && 'In backup',
      },
      readFile,
      (busy) => {
        for (const el of form.querySelectorAll(
          '#saveBuild,#editCards,#openFields,#fresh,#example,#readStats,#backup,#addRows,#nextStep,#backFiles',
        ))
          el.disabled = busy
      },
    )
    if (pendingPaste) {
      const paste = form.querySelector('#gamePaste')
      paste.value = pendingPaste
      paste.dispatchEvent(new Event('input'))
    }
    for (const el of form.querySelectorAll('details'))
      if (open.has(el.querySelector('summary').textContent)) el.open = true
    const selector = form.querySelector('#filter')
    const search = form.querySelector('#searchUpgrades')
    const preserveSearch = Boolean(filter)
    if (!filter) filter = 'left'
    form.querySelector('#groups').onclick = (event) => {
      const clicked = event.target.closest('[data-rank]')
      if (!clicked || clicked.disabled) return
      const input = clicked.closest('.upgrade-row').querySelector('input')
      const action = clicked.dataset.rank
      if (action === 'max') input.value = input.max
      if (action === 'decrease') input.stepDown()
      if (action === 'increase') input.stepUp()
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    selector.onchange = () => {
      filter = selector.value
      search.value = ''
      showUpgrades()
    }
    if (preserveSearch) search.value = previousQuery
    search.oninput = () => showUpgrades()
    form.querySelector('#readStats').onclick = () => {
      if (!readyForReview()) return
      setup(
        p,
        modal,
        (next) => {
          info.defer = false
          reviewedStats = true
          view = 'edit'
          updateDraft(next)
          setView('edit')
          notify('Draft updated. Save game to keep it.')
        },
        stats,
        (next) => {
          if (save(next) === false) {
            reviewedStats = true
            view = 'edit'
            info.defer = false
            updateDraft(next)
            form.querySelector('#saveIssue').scrollIntoView({ block: 'center' })
          }
        },
        receivedJSON && scannedCards,
        info,
      )
    }
    form.querySelector('#cancel').onclick = restore
    form.querySelector('#fresh').onclick = () => {
      form.querySelector('#gamePaste').value = ''
      stats = null
      info = imports()
      receivedJSON = scannedCards = reviewedStats = false
      view = 'import'
      p = blank()
      filter = ''
      render()
      window.scrollTo(0, 0)
    }
    form.querySelector('#example').onclick = () => {
      form.querySelector('#gamePaste').value = ''
      stats = null
      info = imports()
      receivedJSON = scannedCards = reviewedStats = false
      view = 'edit'
      p = demo()
      filter = ''
      render()
      window.scrollTo(0, 0)
    }
    form.querySelector('#backup').onclick = () => {
      try {
        syncCards()
        if (info.defer)
          throw Error('Review your miner stats or enter total Infernal cards before exporting.')
        exportData(validate(p))
      } catch (e) {
        notify(e.message)
      }
    }
    form.querySelector('#max').onclick = () => {
      if (p.source === 'Example') p.source = 'Manual'
      for (const k of available(p)) p.up[k] = upCap(p, k)
      info.rows = {}
      delete info.coverage
      info.originalRows = {}
      info.before = {}
      p.pending = []
      filter = 'all'
      render()
      notify('Maxed available upgrades. Save to keep changes.')
    }
    showUpgrades()
    update()
    setView(view, false)
  }
  function lockedRanks() {
    return Object.keys(p.up).filter((k) => p.up[k] > 0 && requiredStage[k] > p.record)
  }
  function rankStatus(row, rows) {
    const id = Number(row.dataset.upgrade)
    const input = row.querySelector('input')
    const valid = input.validity.valid
    const changed = rows.changed.includes(id)
    const pending = rows.check.includes(id)
    row.classList.toggle('pending', pending)
    row.classList.toggle('rank-changed', changed)
    row.querySelector('em').textContent =
      pending
        ? ' · To check'
        : changed
          ? original.up[id] === p.up[id]
            ? ' · Confirmed'
            : ' · Was ' + (original.up[id] ?? 0)
          : ''
    const control = (k) => row.querySelector('[data-rank="' + k + '"]')
    control('decrease').disabled = !valid || input.valueAsNumber <= 0
    control('increase').disabled = !valid || input.valueAsNumber >= +input.max
    control('max').hidden = pending
    control('max').disabled = input.valueAsNumber === +input.max
    control('confirm').hidden = !pending
    control('confirm').disabled = !valid
  }
  function counts(rows) {
    const { all, changed } = rows
    const maxed = all.filter((id) => p.up[id] === upCap(p, id)).length
    form.querySelector('#upgradeCount').textContent =
      maxed + ' of ' + all.length + ' maxed' +
      (changed.length ? ' · ' + changed.length + ' changed' : '')
    const selector = form.querySelector('#filter')
    const labels = { all: 'All', left: 'Below max', check: 'To check', changed: 'Changed' }
    for (const option of selector.options) {
      option.textContent = labels[option.value] + ' · ' + rows[option.value].length
      option.disabled = option.value === 'changed' && !rows.changed.length
    }
  }
  function showUpgrades() {
    const locked = lockedRanks()
    const alert = form.querySelector('#rankAlert')
    alert.hidden = !locked.length
    if (locked.length)
      alert.querySelector('span').textContent =
        'Saved ranks require stage ' +
        Math.max(...locked.map((k) => requiredStage[k])) +
        '. Check your highest stage or clear those ranks.'
    const rows = upgradeRowsFor(p, original)
    const selector = form.querySelector('#filter')
    if (!Object.hasOwn(rows, filter) || (filter === 'check' && !rows.check.length)) filter = 'left'
    form.querySelector('#groups').classList.toggle('flat', filter !== 'all')
    selector.innerHTML = '<option value="all"></option><option value="left"></option>' +
      (rows.check.length ? '<option value="check"></option>' : '') +
      '<option value="changed"></option>'
    selector.value = filter
    counts(rows)
    const term = form.querySelector('#searchUpgrades').value.trim()
    let visible = 0
    for (const group of form.querySelectorAll('#groups details')) {
      let count = 0
      for (const row of group.querySelectorAll('.upgrade-row')) {
        const k = Number(row.dataset.upgrade)
        row.hidden = !rows[filter].includes(k) || !matchesUpgrade(k, term)
        rankStatus(row, rows)
        if (!row.hidden) count++
      }
      group.hidden = !count
      if (term || filter !== 'all' || rows.all.length <= 12) group.open = true
      visible += count
    }
    const empty = form.querySelector('#noUpgrades')
    empty.hidden = visible > 0
    empty.textContent = !term && filter === 'left' ? 'All available upgrades are maxed.' : 'No matching upgrades.'
  }
  function update() {
    const status = form.querySelector('#statusNote')
    const changed = dirty()
    status.classList.toggle('changed', changed)
    status.textContent = changed ? 'Unsaved edits' : existing ? 'Saved locally' : 'New profile'
    form.querySelector('#pendingReview').hidden = !stats || reviewedStats
    const cooldown = form.elements['ext.abilityPct']
    cooldown.closest('label').hidden = cooldown.disabled = p.ext.ability !== 4
    form.querySelector('#abilityTip').hidden = cooldown.disabled
    const used = p.stats.reduce((a, b) => a + b, 0)
    const el = form.querySelector('#used')
    const left = budget(p) - used
    el.textContent = Number.isFinite(left)
      ? used + ' / ' + budget(p) + (left > 0 ? ' · ' + left + ' left' : left < 0 ? ' · ' + -left + ' over' : '')
      : 'Check points'
    el.className = left >= 0 ? 'sub' : 'bad'
    const toggle = form.querySelector('#capUpgrade')
    const unlocked = p.record >= requiredStage[45]
    toggle.disabled = toggle.closest('label').hidden = !unlocked
    toggle.checked = p.up[45] === 1
    const limits = caps(p)
    limits.forEach((max, i) => {
      const input = form.elements['stats.' + i]
      if (!input) return
      input.max = max
      const row = input.closest('.point-row')
      row.querySelector('small').textContent = '/ ' + max
      row.querySelector('i').style.width = Math.min(100, (input.valueAsNumber || 0) * 100 / max) + '%'
      row.querySelector('[data-step="down"]').disabled = !input.validity.valid || input.valueAsNumber <= 0
      row.querySelector('[data-step="up"]').disabled = !input.validity.valid || input.valueAsNumber >= max
    })
    const display = form.querySelector('#minerReadout')
    const totals = player(p)
    for (const [key, value] of Object.entries({
      xp: totals.xp, frag: totals.frag, superCrit: totals.superCrit * 100,
    })) display.querySelector('[data-miner="' + key + '"]').textContent =
      Number.isFinite(value) ? value.toFixed(2) + (key === 'superCrit' ? '%' : '×') : '—'
    const note = form.querySelector('#capNote')
    note.textContent = unlocked
      ? 'Stage ' + requiredStage[45] + ' · Mythic upgrade · STR and AGI cap at ' + limits[0]
      : 'Strength and Agility cap at 50. The +5 upgrade unlocks at stage ' + requiredStage[45] + '.'
    if (unlocked && !toggle.checked && p.stats.some((n, i) => n > limits[i] && limits[i] > 0))
      note.textContent = 'Over the base cap. Check whether you bought the stage 42 Mythic upgrade.'
    for (const threshold of [38, 66]) {
      const choice = form.elements['ext.ob' + threshold + 'Claim']
      choice.disabled = !(p.ext.obelisk >= threshold)
      choice.closest('label').querySelector('.fill-label').hidden = choice.disabled
      choice.options[0].textContent = choice.disabled ? 'Locked' : 'Auto · on'
      choice.value = choice.disabled ? '0' : String(p.ext['ob' + threshold + 'Claim'])
    }
    form.querySelector('#obNote').textContent =
      (p.asc ? 'Ascension I and II require OB66 or higher. ' : '') +
      'Auto assumes unlocked rewards are claimed.'
  }
  form.oninput = (event) => {
    const el = event.target
    if (!el.name) return
    if (p.source === 'Example') p.source = 'Manual'
    const [part, k] = el.name.split('.')
    const value =
      el.type === 'checkbox' ? Number(el.checked) : el.value === '' ? NaN : Number(el.value)
    if (part === 'ext') info.manual.add(k)
    if (part === 'cards') {
      syncCards()
      update()
      return
    }
    if (part === 'ext' && k === 'totalInf') {
      setCardTotal(p, el.value, info)
      const tile = form.querySelector('[data-pick="infernal"]')
      tile.querySelector('small').textContent = p.totalInfChecked
        ? p.ext.totalInf + ' across all sets'
        : 'All sets · optional'
      tile.querySelector('em').textContent = p.totalInfChecked ? 'Replace' : 'Upload'
      tile.closest('.intake-card').classList.toggle('done', p.totalInfChecked)
      const tip = form.querySelector('#draftTip')
      tip.hidden = false
      tip.textContent = info.defer
        ? 'Enter Total Infernal Cards or review miner stats.'
        : 'Tap Save game to keep your changes.'
      el.required = false
      el.closest('label').querySelector('small.imported')?.remove()
      reviewedStats = false
      update()
      return
    }
    if (part === 'up') {
      if (k in info.rows) info.rows[k] = value
      info.manual.add('up.' + k)
      if (info.coverage?.applied) delete info.coverage.applied[k]
      if (info.coverage) info.coverage.complete = false
    }
    if (part === 'speed') info.manual.add('speed')
    if (part === 'record' || part === 'level') {
      if (Object.keys(info.coverage?.applied || {}).length && p[part] !== value) {
        const replaced = Object.keys(info.coverage.applied)
        clearHidden(p, info)
        for (const id of replaced) {
          const input = form.elements['up.' + id]
          if (input) input.value = p.up[id] ?? 0
        }
        showUpgrades()
        form.querySelector('#extraStatus').textContent = 'Build changed. Check hidden levels again.'
      }
      if (stats) {
        stats[part] = value
        reviewedStats = false
      }
      el.closest('label').querySelector('small')?.remove()
    }
    if (part === 'asc') setTier(p, value)
    else if (mainKeys.includes(part)) p[part] = value
    else if (['ext', 'stats', 'cards', 'up'].includes(part) && !el.closest('.diggy'))
      p[part][k] = value
    if (part === 'up' && el.validity.valid && p.pending?.includes(Number(k))) {
      p.pending = p.pending.filter((id) => id !== Number(k))
      header(p)
      bindReviewLink()
    }
    if (part === 'up') {
      const rows = upgradeRowsFor(p, original)
      rankStatus(el.closest('.upgrade-row'), rows)
      counts(rows)
    }
    if (part === 'ext' || mainKeys.includes(part)) {
      reviewedStats = false
    }
    if (part === 'ext') {
      if (k === 'obelisk') delete p.priorObelisk
      const stale = [k]
      if (components.includes(k)) {
        p.ext.infernalMulti = 0
        form.elements['ext.infernalMulti'].value = '0'
        stale.push('infernalMulti')
      }
      p.from = p.from.filter((x) => !stale.includes(x))
      for (const key of stale)
        form.elements['ext.' + key]?.closest('label').querySelector('small.imported')?.remove()
    }
    update()
  }
  form.onchange = (e) => {
    if (
      e.target.name === 'ext.obelisk' &&
      p.asc &&
      e.target.validity.rangeUnderflow &&
      p.ext.obelisk >= 0 &&
      Number.isInteger(p.ext.obelisk)
    ) {
      p = withObelisk(p)
      e.target.value = p.ext.obelisk
      update()
      notify('Ascension I and II require at least OB66.')
    }
    if (!e.target.validity.valid) return
    if (e.target.name.startsWith('cards.')) {
      syncCards()
      update()
    }
    if (e.target.name === 'record') {
      showUpgrades()
      refreshCards()
      return
    }
    if (!['asc', 'level'].includes(e.target.name)) return
    // Keep focus and the next click target when the user leaves a number input.
    if (e.target.name === 'level') {
      for (const k of [3, 4, 5]) {
        const input = form.elements['up.' + k]
        input.max = upCap(p, k)
        input.closest('.upgrade-row').querySelector('small b').textContent = input.max
      }
      showUpgrades()
      return
    }
    if (e.target.name === 'asc') {
      let changed = false
      for (const k of Object.keys(p.up))
        if (p.up[k] > upCap(p, k)) {
          p.up[k] = upCap(p, k)
          changed = true
        }
      const cap = caps(p)
      p.stats.forEach((v, i) => {
        if (!cap[i] && v) {
          p.stats[i] = 0
          changed = true
        }
      })
      for (const k of Object.keys(p.cards)) {
        const max =
          (!p.asc && k.startsWith('div')) || (p.asc !== 2 && k.endsWith('4')) ? 0 : p.asc ? 4 : 3
        if (p.cards[k] > max) {
          p.cards[k] = max
          changed = true
        }
      }
      if (changed) notify('Locked values adjusted. Cancel to revert.')
    }
    if (e.target.name === 'asc') {
      if (info.defer) setCardTotal(p, '', info)
      if (!p.asc) delete p.infernalArch
      filter = 'left'
      if (p.pending) p.pending = p.pending.filter((k) => available(p).includes(k))
      render()
    }
  }
  form.noValidate = true
  form.onsubmit = (e) => {
    e.preventDefault()
    if (view !== 'edit' && e.submitter) {
      // The keyboard's enter key follows the visible wizard action.
      form.querySelector(view === 'import' ? '#nextStep' : '#readStats').click()
      return
    }
    try {
      if (!readyForReview(true)) return
      if (info.defer || p.ext.totalInf < archCount(p.cards)) {
        reveal(form.elements['ext.totalInf'])
        notify('Enter the total across all sets, at least ' + archCount(p.cards) + ', or upload Infernals.')
        return
      }
      if (stats && !reviewedStats) {
        modal(
          'Save with current upgrade levels?',
          '<p>Your card grades will be saved. The miner screenshot also contains stats you can use to find upgrade levels.</p>' +
            '<div class="draft-actions"><button type="button" class="outlined" id="reviewBeforeSave">Review stats</button>' +
            '<button type="button" class="primary" id="saveCurrent">Save game</button></div>',
        )
        document.getElementById('reviewBeforeSave').onclick = () => {
          document.getElementById('dialog').close()
          form.querySelector('#readStats').click()
        }
        document.getElementById('saveCurrent').onclick = () => {
          document.getElementById('dialog').close()
          reviewedStats = true
          form.requestSubmit()
        }
        return
      }
      if (lockedRanks().length) {
        setView('edit')
        showUpgrades()
        form.querySelector('#rankAlert').scrollIntoView({ block: 'center' })
        return
      }
      if (p.pending) p.pending = p.pending.filter((k) => available(p).includes(k))
      save(validate(p))
    } catch (err) {
      showFields()
      notify(err.message)
    }
  }
  const baseline = JSON.stringify(p)
  const dirty = () =>
    !!(
      stats ||
      receivedJSON ||
      scannedCards ||
      Object.keys(info.rows).length ||
      form.querySelector('#gamePaste')?.value.trim() ||
      JSON.stringify(p) !== baseline
    )
  render()
  return {
    dirty,
    warn,
    releaseImages() { delete info.statTiles },
    home: () => setView(existing ? 'edit' : 'import'),
    startImport: () => setView('import'),
  }
}
