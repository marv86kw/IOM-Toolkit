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
import { setup } from './setup.js'
import { available } from './infer.js'
import { names, blockIDs, ores, upgrades, requiredStage } from './tables.js'
import { external, components, validate, blank, demo, parseSave, withObelisk } from './profile.js'
import { budget, caps, upCap, obeliskMinimum } from './player.js'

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
export function editor(
  form,
  initial,
  save,
  restore,
  exportData,
  notify,
  modal,
  header,
  resume = true,
) {
  form.replaceChildren()
  const viewKey = 'iom-tools:game-view:1'
  let view
  try {
    if (resume) view = JSON.parse(sessionStorage.getItem(viewKey))
  } catch {}
  const title = (d) => d.querySelector('summary')?.textContent
  function remember() {
    const open = Array.from(form.querySelectorAll('details[open]'), title)
    const query = form.querySelector('#searchUpgrades').value
    try {
      sessionStorage.setItem(
        viewKey,
        JSON.stringify({ open, query, manual, filter, y: window.scrollY }),
      )
    } catch {}
  }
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
  let filter = view?.filter || ''
  let manual = !!view?.manual,
    stats = null,
    scannedCards = false,
    reviewedStats = false
  function showFields() {
    manual = true
    form.querySelector('#gameFields').hidden = false
    form.querySelector('#openFields').hidden = true
    form.querySelector('#readStats').hidden = false
    form.querySelector('.bottom').hidden = false
    form.querySelector('#saveBuild').hidden = false
    form.querySelector('#backup').hidden = false
    form.querySelector('#gameFields').scrollIntoView({ block: 'start' })
  }
  function readFile(key, value) {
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
          updateDraft(next)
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
        '<p>Compare this number with the line under Infernal Card Bonuses. It includes every card set. ' +
          helpButton('infernal') +
          '</p>' +
          '<label>All sets<input type="number" required inputmode="numeric" min="' +
          archCount(p.cards) +
          '" max="100000" id="confirmTotal" value="' +
          value +
          '"></label>' +
          '<p class="sub">Archaeology Infernals in this build · ' +
          archCount(p.cards) +
          '</p>' +
          '<button class="primary full" id="applyTotal" type="button">Use total</button>',
      )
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
      reviewCards(value)
    }
  }
  function updateDraft(next) {
    p = next
    filter = ''
    render()
  }
  function reviewCards(scan, editing = false) {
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
        .map((i) =>
          field('up.' + i, upgrades[i][0] + ' · ' + upCap(p, i), p.up[i] || 0, upCap(p, i)),
        )
        .join('')
    form.innerHTML =
      '<section class="panel edit import-panel">' +
      '<div class="head"><h2 id="importTitleMain" tabindex="-1">Import game data</h2><button type="button" class="quiet" id="backup">Export JSON</button></div>' +
      (existing || manual
        ? '<div class="edit-shortcuts"><button class="quiet" type="button" id="jumpBuild">Stat points</button><button class="quiet" type="button" id="jumpUpgrades">Upgrades</button><button class="quiet" type="button" id="jumpCards">Cards</button></div>'
        : '') +
      '<div class="intake-tiles" id="myUploads"></div>' +
      '<div class="card-corrections"><button type="button" class="outlined" id="editCards">Edit card grades</button>' +
      '<p class="intake-lead" id="draftTip" role="status"></p></div>' +
      '<div class="inputs basics">' +
      field('level', 'Arch level', p.level, 999, 1) +
      field('record', 'Highest stage', p.record, 999, 1) +
      select('asc', 'Ascension', p.asc, ['None', 'I', 'II']) +
      '</div><div id="rankAlert" class="held-stat" hidden><span></span> <button type="button" class="quiet">Clear locked ranks</button></div>' +
      extrasMarkup +
      (info.reset
        ? '<p class="held-stat">Level or Ascension changed · check points and Speed Mod Pool again.</p>'
        : '') +
      (info.prior
        ? '<p class="sub resume-note">Updating saved game · Level ' +
          info.prior.level +
          ' · Record ' +
          info.prior.record +
          ' · Ascension ' +
          info.prior.asc +
          '</p>'
        : '') +
      '<div class="manual-entry"><div class="head"><h3>Account bonuses</h3><span class="fill-label">Manual fill</span></div><p class="sub">Use the middle chest counter in Relics → Summary. Leave out Mythic rolls from regular chests.</p>' +
      '<div class="inputs basics">' +
      founderField(p.ext.founder, 'ext.', p.from.includes('founder')) +
      guidedField('chests', extFields(['chests'])) +
      guidedField('infernal', extFields(['totalInf'])) +
      speedField('profileSpeed', p.speed) +
      extFields(['ability', 'abilityPct']) +
      '</div><div class="bonus-options">' +
      ['archBundle', 'ascBundle', 'dc14', 'dc17'].map(toggle).join('') +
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
            ? '<p class="sub bonus-tip">0 uses the calculated infernal multiplier.</p>'
            : '') +
          '</div>'
        : '') +
      (imported.length
        ? group(
            'From JSON · ' + imported.length,
            extFields(imported) +
              (imported.includes('infernalMulti')
                ? '<p class="sub wide">The imported infernal multiplier includes external bonuses. Use 0 for automatic.</p>'
                : ''),
          )
        : '') +
      '<div class="draft-actions"><button type="button" id="openFields" class="outlined" ' +
      (manual ? 'hidden' : '') +
      '>' +
      (existing || stats || receivedJSON || scannedCards ? 'Edit manually' : 'Enter manually') +
      '</button>' +
      '<button type="button" class="quiet" id="readStats">' +
      (stats ? (reviewedStats ? 'Recheck stats' : 'Review stats →') : 'Find upgrades manually') +
      '</button></div>' +
      '</section>' +
      '<section class="panel edit" id="gameFields" ' +
      (manual ? '' : 'hidden') +
      '><h2>Build &amp; upgrades</h2>' +
      '<div class="head"><h3>Stat points <small class="fill-label">Manual fill</small></h3><span id="used"></span></div>' +
      '<label class="access-toggle"><input type="checkbox" id="capUpgrade">I bought 2× XP and +5 to all stat caps</label>' +
      '<p class="sub" id="capNote" role="status"></p>' +
      '<div class="inputs points">' +
      names.map((k, i) => (cap[i] ? field('stats.' + i, k, p.stats[i], cap[i]) : '')).join('') +
      '</div>' +
      '<div class="head"><h3>Upgrades</h3><button type="button" class="quiet" id="max">Max available</button></div>' +
      '<div class="filterbar"><select aria-label="Show upgrades" id="filter"></select><input type="search" id="searchUpgrades" aria-label="Search upgrades" placeholder="Search upgrades"></div>' +
      '<div id="groups">' +
      group('Gems & abilities', upgradesFor(3, 8)) +
      group('Upgrades 9–25', upgradesFor(9, 25)) +
      group('Upgrades 26–40', upgradesFor(26, 40)) +
      group('Upgrades 41–55', upgradesFor(41, 55)) +
      '<p id="noUpgrades" class="sub" hidden>No matching upgrades</p></div>' +
      '<h3 id="cardHeading">Block cards</h3>' +
      access('infernalAccess', p.infernalArch) +
      cards +
      '</section><div class="bottom"><button type="button" id="fresh" class="quiet">New profile</button><button type="button" id="example" class="quiet">Example</button><button type="button" class="quiet" id="cancel">Cancel</button><button type="submit" id="saveBuild" class="primary" ' +
      (p.source === 'Example' && !manual ? 'hidden' : '') +
      '>Save game</button></div>'
    for (const [id, to] of [
      ['jumpBuild', '#used'],
      ['jumpUpgrades', '#filter'],
      ['jumpCards', '#cardHeading'],
    ]) {
      form.querySelector('#' + id)?.addEventListener('click', () => {
        showFields()
        form.querySelector(to).scrollIntoView({ block: 'center' })
      })
    }
    form.querySelector('#infernalAccess').onchange = (e) => {
      p.infernalArch = e.target.checked
      refreshCards()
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
      if (!stats && Object.keys(info.rows).length) manual = true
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
    form.querySelector('#readStats').hidden = !manual && !stats
    const changedCards =
      info.cardsEdited || info.manual.has('totalInf') || p.from.includes('totalInf')
    form.querySelector('.bottom').hidden = !manual && !backup && !existing && !changedCards
    form.querySelector('#editCards').onclick = () => {
      syncCards()
      reviewCards(Object.fromEntries(blockIDs.map((id) => [id, p.cards[id] ?? 0])), true)
    }
    form.querySelector('#backup').hidden = !existing && !manual && !backup
    const tip = form.querySelector('#draftTip')
    tip.textContent = info.defer
      ? 'Enter Total Infernal Cards, upload Infernals or review miner stats before saving.'
      : changedCards
        ? 'Card changes are in your draft. Tap Save game to keep them.'
        : backup
          ? 'Backup loaded'
          : ''
    tip.hidden = !tip.textContent
    const reviewLink = document.querySelector('#hero .review-link')
    if (reviewLink)
      reviewLink.onclick = () => {
        showFields()
        form.querySelector('#filter').scrollIntoView({ block: 'center' })
      }
    form.querySelector('#openFields').onclick = () => {
      showFields()
    }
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
          '#saveBuild,#editCards,#openFields,#fresh,#example,#readStats,#backup,#addRows',
        ))
          el.disabled = busy
      },
    )
    if (pendingPaste) {
      const paste = form.querySelector('#gamePaste')
      paste.value = pendingPaste
      paste.dispatchEvent(new Event('input'))
    }
    if (stats && !reviewedStats) form.querySelector('#readStats').className = 'primary'
    for (const el of form.querySelectorAll('details'))
      if (open.has(el.querySelector('summary').textContent)) el.open = true
    const selector = form.querySelector('#filter')
    const search = form.querySelector('#searchUpgrades')
    if (!filter) {
      const left = available(p).filter((k) => (p.up[k] || 0) < upCap(p, k))
      filter = p.pending?.length ? 'check' : left.length > 0 && left.length < 10 ? 'left' : 'all'
    }
    selector.onchange = () => {
      filter = selector.value
      search.value = ''
      showUpgrades()
    }
    if (filter) search.value = previousQuery
    search.oninput = () => showUpgrades()
    form.querySelector('#readStats').onclick = () => {
      if (form.querySelector('#gamePaste').value.trim()) {
        notify('Use the pasted JSON or clear it before reviewing stats.')
        form.querySelector('#gamePaste').focus()
        return
      }
      syncCards()
      const invalid = form.querySelector('.import-panel :invalid')
      if (invalid) {
        const details = invalid.closest('details')
        if (details) details.open = true
        invalid.reportValidity()
        return
      }
      setup(
        p,
        modal,
        (next) => {
          info.defer = false
          reviewedStats = true
          manual = true
          updateDraft(next)
          form.querySelector('#filter').scrollIntoView({ block: 'center' })
          notify('Draft updated. Save game to keep it.')
        },
        stats,
        save,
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
      manual = true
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
      manual = true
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
  }
  function lockedRanks() {
    return Object.keys(p.up).filter((k) => p.up[k] > 0 && requiredStage[k] > p.record)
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
    const active = available(p)
    const left = active.filter((k) => (p.up[k] || 0) < upCap(p, k))
    const pending = (p.pending || []).filter((k) => active.includes(k))
    const selector = form.querySelector('#filter')
    if (filter === 'check' && !pending.length) filter = 'all'
    selector.innerHTML =
      '<option value="all">All · ' +
      active.length +
      '</option><option value="left">Below max · ' +
      left.length +
      '</option>' +
      (pending.length ? '<option value="check">To check · ' + pending.length + '</option>' : '')
    selector.value = filter
    const term = form.querySelector('#searchUpgrades').value.trim().toLowerCase()
    let visible = 0
    for (const group of form.querySelectorAll('#groups details')) {
      let count = 0
      for (const label of group.querySelectorAll('label')) {
        const input = label.querySelector('input'),
          k = Number(input.name.slice(3))
        const allowed = filter === 'check' ? pending : filter === 'left' ? left : active
        label.hidden = !allowed.includes(k) || !label.textContent.toLowerCase().includes(term)
        label.classList.toggle('pending', pending.includes(k))
        if (!label.hidden) count++
      }
      group.hidden = !count
      if (term || filter !== 'all' || active.length <= 12) group.open = true
      visible += count
    }
    form.querySelector('#noUpgrades').hidden = visible > 0
  }
  function update() {
    const cooldown = form.elements['ext.abilityPct']
    cooldown.closest('label').hidden = cooldown.disabled = p.ext.ability !== 4
    const used = p.stats.reduce((a, b) => a + b, 0)
    const el = form.querySelector('#used')
    el.textContent = used + ' / ' + budget(p)
    el.className = used > budget(p) ? 'bad' : 'sub'
    const toggle = form.querySelector('#capUpgrade')
    const unlocked = p.record >= requiredStage[45]
    toggle.disabled = toggle.closest('label').hidden = !unlocked
    toggle.checked = p.up[45] === 1
    const limits = caps(p)
    limits.forEach((max, i) => {
      const input = form.elements['stats.' + i]
      if (input) input.max = max
    })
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
      form.querySelector('.bottom').hidden = false
      el.required = false
      el.closest('label').querySelector('small.imported')?.remove()
      reviewedStats = false
      update()
      return
    }
    if (part === 'up') {
      if (k in info.rows) info.rows[k] = value
      info.manual.add('up.' + k)
      if (info.coverage) info.coverage.complete = false
    }
    if (part === 'speed') info.manual.add('speed')
    if (part === 'record' || part === 'level') {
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
      el.closest('label').classList.remove('pending')
      header(p)
    }
    if (part === 'ext' || mainKeys.includes(part)) {
      reviewedStats = false
      if (stats) {
        const review = form.querySelector('#readStats')
        review.className = 'primary'
        review.textContent = 'Review stats →'
      }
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
    if (e.target.name.startsWith('up.')) {
      // Leave an edited row in place until the user next filters.
      const active = available(p)
      const select = form.querySelector('#filter')
      select.options[1].textContent =
        'Below max · ' + active.filter((k) => (p.up[k] || 0) < upCap(p, k)).length
      if (select.options[2])
        select.options[2].textContent = 'To check · ' + (p.pending?.length || 0)
    }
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
        input.closest('label').querySelector('span').textContent =
          upgrades[k][0] + ' · ' + input.max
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
      filter = 'all'
      if (p.pending) p.pending = p.pending.filter((k) => available(p).includes(k))
      render()
    }
  }
  form.noValidate = true
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      if (form.querySelector('#gamePaste').value.trim()) {
        notify('Use the pasted JSON or clear it before saving.')
        form.querySelector('#gamePaste').focus()
        return
      }
      syncCards()
      if (info.defer || p.ext.totalInf < archCount(p.cards)) {
        const total = form.elements['ext.totalInf']
        total.focus()
        total.scrollIntoView({ block: 'center' })
        notify(
          'Enter Total Infernal Cards across all sets, at least ' +
            archCount(p.cards) +
            ', or upload Infernals.',
        )
        return
      }
      const invalid = form.querySelector(':invalid')
      if (invalid) {
        showFields()
        const panel = invalid.closest('details')
        if (panel) {
          filter = 'all'
          form.querySelector('#searchUpgrades').value = ''
          showUpgrades()
          panel.open = true
        }
        invalid.reportValidity()
        return
      }
      if (stats && !reviewedStats && !manual) {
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
  render()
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
  if (view) {
    form.querySelector('#searchUpgrades').value = view.query || ''
    showUpgrades()
    for (const d of form.querySelectorAll('details')) d.open = !!view.open?.includes(title(d))
    requestAnimationFrame(() => {
      if (!form.hidden) window.scrollTo(0, view.y || 0)
    })
  }
  return { dirty, remember }
}
