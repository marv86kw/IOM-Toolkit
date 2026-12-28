import { names, blockIDs, ores, upgrades, requiredLevel } from './tables.js'
import { external, components, validate, blank, demo } from './profile.js'
import { budget, caps, upCap } from './player.js'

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
        (s, i) => '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + s + '</option>',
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
export function editor(form, initial, save, restore, exportData, notify) {
  let p = structuredClone(initial)
  function render() {
    const open = new Set(
      [...form.querySelectorAll('details[open]')].map((t) => t.querySelector('summary').textContent),
    )
    const cap = caps(p)
    const extFields = (keys) =>
      keys
        .map((k) => {
          const [name, max, min] = external[k],
            val = p.ext[k],
            tag = p.from.includes(k)
          if (k === 'ability') return select('ext.' + k, name, val, levels, tag)
          if (max === 1) return select('ext.' + k, name, val, ['Off', 'On'], tag)
          if (k === 'dino') return field('ext.' + k, 'Dino rank · idol caps', val, max, min, '1', tag)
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
    const cards = [1, 2, 3, 4]
      .filter((t) => t < 4 || p.asc === 2)
      .map((t) =>
        group(
          'Tier ' + t + ' cards',
          blockIDs
            .filter((id, i) => id.endsWith(String(t)) && (p.asc || i % 7 !== 6))
            .map((id) =>
              select(
                'cards.' + id,
                ores[blockIDs.indexOf(id) % 7],
                p.cards[id] || 0,
                levels.slice(0, p.asc ? 5 : 4),
              ),
            )
            .join(''),
        ),
      )
      .join('')
    const upgradesFor = (start, end) =>
      Object.keys(upgrades)
        .filter((i) => +i >= start && +i <= end && upCap(p, i) > 0)
        .map((i) => field('up.' + i, upgrades[i][0] + ' · ' + upCap(p, i), p.up[i] || 0, upCap(p, i)))
        .join('')
    form.innerHTML =
      '<section class="panel edit">' +
      '<div class="head"><h2>My Game</h2><button type="button" class="quiet" id="backup">Export JSON</button></div>' +
      '<div class="inputs">' +
      select('asc', 'Ascension', p.asc, ['None', 'I', 'II']) +
      field('level', 'Arch level', p.level, 999, 1) +
      field('record', 'Highest Arch floor', p.record, 999, 1) +
      field('speed', 'Speed pool', p.speed, Number.MAX_SAFE_INTEGER) +
      '</div>' +
      '<div class="head"><h3>Stat points</h3><span id="used"></span></div>' +
      '<div class="inputs points">' +
      names.map((k, i) => (cap[i] ? field('stats.' + i, k, p.stats[i], cap[i]) : '')).join('') +
      '</div>' +
      '<div class="head"><h3>Upgrades</h3><button type="button" class="quiet" id="max">Max available</button></div>' +
      group('Gems & abilities', upgradesFor(3, 8)) +
      group('Upgrades 9–25', upgradesFor(9, 25)) +
      group('Upgrades 26–40', upgradesFor(26, 40)) +
      group('Upgrades 41–55', upgradesFor(41, 55)) +
      '<h3>Block cards</h3>' +
      cards +
      '<h3>Account bonuses</h3>' +
      '<p class="sub">' +
      (p.from.length ? p.from.length + ' imported · ' : '') +
      '−1 means locked for pet ranks.</p>' +
      group(
        'Obelisk, pets & skills',
        extFields(['obelisk', 'founder', 'axolotl', 'dino', 'bonker', 'avada', 'geoduck', 'chests']),
        !!p.from.length,
      ) +
      group('Bundles & challenges', extFields(['archBundle', 'ascBundle', 'dc14', 'dc17'])) +
      group(
        'Idols, cards & world bonuses',
        extFields([
          'ability',
          'abilityPct',
          'totalInf',
          'infernalMulti',
          'hestia',
          'hades',
          'lynx',
          'kromak',
          'gilded',
          'quest22',
        ]) +
          '<p class="sub wide">An imported infernal multiplier already includes external bonuses. Edit a component to recalculate it. Use 0 for automatic.</p>',
      ) +
      '<div class="bottom"><button type="button" id="fresh" class="quiet">New profile</button><button type="button" id="example" class="quiet">Example</button><button type="button" class="quiet" id="cancel">Cancel</button><button type="submit" class="primary">Save game</button></div></section>'
    for (const el of form.querySelectorAll('details'))
      if (open.has(el.querySelector('summary').textContent)) el.open = true
    form.querySelector('#cancel').onclick = restore
    form.querySelector('#fresh').onclick = () => {
      p = blank()
      render()
      window.scrollTo(0, 0)
    }
    form.querySelector('#example').onclick = () => {
      p = demo()
      render()
      window.scrollTo(0, 0)
    }
    form.querySelector('#backup').onclick = () => {
      try {
        exportData(validate(p))
      } catch (e) {
        notify(e.message)
      }
    }
    form.querySelector('#max').onclick = () => {
      if (p.source === 'Example') p.source = 'Manual'
      for (const k of Object.keys(upgrades)) {
        if (p.level >= (requiredLevel[k] || 0)) p.up[k] = upCap(p, k)
      }
      render()
      notify('Maxed for this level and ascension. Save to keep changes.')
    }
    update()
  }
  function update() {
    const used = p.stats.reduce((a, b) => a + b, 0)
    const el = form.querySelector('#used')
    el.textContent = used + ' / ' + budget(p)
    el.className = used > budget(p) ? 'bad' : 'sub'
  }
  form.oninput = (event) => {
    const el = event.target
    if (p.source === 'Example') p.source = 'Manual'
    const [part, k] = el.name.split('.')
    const value = el.value === '' ? NaN : Number(el.value)
    if (mainKeys.includes(part)) p[part] = value
    else if (['ext', 'stats', 'cards', 'up'].includes(part)) p[part][k] = value
    if (part === 'ext') {
      const stale = [k]
      if (components.includes(k)) {
        p.ext.infernalMulti = 0
        form.elements['ext.infernalMulti'].value = '0'
        stale.push('infernalMulti')
      }
      p.from = p.from.filter((x) => !stale.includes(x))
      for (const key of stale)
        form.elements['ext.' + key]?.closest('label').querySelector('small')?.remove()
    }
    update()
  }
  form.onchange = (e) => {
    if (!['asc', 'level', 'up.45'].includes(e.target.name) || !e.target.validity.valid) return
    // Keep focus and the next click target when the user leaves a number input.
    if (e.target.name === 'level') {
      for (const k of [3, 4, 5]) {
        const input = form.elements['up.' + k]
        input.max = upCap(p, k)
        input.closest('label').querySelector('span').textContent = upgrades[k][0] + ' · ' + input.max
      }
      return
    }
    if (e.target.name === 'up.45') {
      caps(p).forEach((max, i) => {
        if (max) form.elements['stats.' + i].max = max
      })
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
    if (e.target.name === 'asc') render()
  }
  form.noValidate = true
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      const invalid = form.querySelector(':invalid')
      if (invalid) {
        const panel = invalid.closest('details')
        if (panel) panel.open = true
        invalid.reportValidity()
        return
      }
      save(validate(p))
    } catch (err) {
      notify(err.message)
    }
  }
  render()
  return () => p
}
