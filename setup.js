import { readPanel } from './scan.js'
import { available, infer, readings } from './infer.js'
import { names, upgrades } from './tables.js'
import { blank, validate } from './profile.js'
import { upCap } from './player.js'

const field = (name, label, v, max = 1e9, step = 1, min = 0) =>
  '<label><span>' +
  label +
  '</span><input type="number" name="' +
  name +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" inputmode="' +
  (step === 1 ? 'numeric' : 'decimal') +
  '" value="' +
  (Number.isFinite(v) ? v : '') +
  '"></label>'

function range(values) {
  return values.length < 5 ? values.join(' / ') : values[0] + '–' + values.at(-1)
}

export function setup(initial, modal, apply, scan = null) {
  const example = initial.source === 'Example'
  const base = example ? blank() : structuredClone(initial)
  modal(
    'Find upgrade levels',
    '<form id="setup">' +
      '<label class="drop">Read stats screenshot<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>' +
      '<p id="scanStatus" class="sub" role="status">Full-width English stats panel · Read on this device</p>' +
      '<div class="inputs setup-main">' +
      field('level', 'Arch level', base.level, 999, 1, 1) +
      field('record', 'Highest stage', base.record, 999, 1, 1) +
      '<label>Ascension<select name="asc">' +
      ['None', 'I', 'II']
        .map((name, i) => '<option value="' + i + '">' + name + '</option>')
        .join('') +
      '</select></label></div>' +
      '<div class="head"><h3>Stat points</h3><span class="sub" id="allocation"></span></div><div class="inputs points">' +
      names.map((name, i) => field('pt' + i, name, base.stats[i], 55)).join('') +
      '</div>' +
      '<p class="sub">' +
      (example
        ? 'Starting fresh. Example cards and bonuses are excluded.'
        : 'Uses the cards and account bonuses in My Game.') +
      '</p>' +
      '<label class="toggle"><input type="checkbox" name="rage">Enrage active in the screenshot</label>' +
      (Object.values(base.up).some(Boolean)
        ? '<label class="toggle"><input type="checkbox" name="keep">Keep entered nonzero upgrade levels</label>'
        : '') +
      '<details id="observed"><summary>Check stats or enter them manually</summary><div class="inputs">' +
      Object.entries(readings)
        .map(([k, [title, unit]]) => field(k, title + ' ' + unit, undefined, 1e9, unit ? 'any' : 1))
        .join('') +
      '</div></details><div id="matches" aria-live="polite"></div>' +
      '<div class="setup-actions"><button type="submit" class="primary" id="calculate">Find levels</button>' +
      '<button type="button" class="primary" id="applyLevels" hidden>Apply to My Game</button></div></form>',
  )
  const form = document.getElementById('setup')
  const el = (name) => form.elements.namedItem(name)
  const button = document.getElementById('applyLevels')
  const calculate = document.getElementById('calculate')
  const output = document.getElementById('matches')
  const status = document.getElementById('scanStatus')
  let result = null,
    anchors = {}
  el('asc').value = base.asc
  function countPoints() {
    const used = names.reduce(
      (n, _, i) => n + (el('pt' + i).disabled ? 0 : Number(el('pt' + i).value)),
      0,
    )
    document.getElementById('allocation').textContent = used + ' assigned'
  }
  function showPoints() {
    for (let i = 0; i < 7; i++) {
      const input = el('pt' + i)
      input.required = true
      input.disabled = i >= 5 + Number(el('asc').value)
      input.parentNode.hidden = input.disabled
    }
    countPoints()
  }
  for (const key of ['level', 'record']) el(key).required = true
  showPoints()
  function invalidate() {
    button.hidden = true
    result = null
    calculate.textContent = 'Find levels'
    output.replaceChildren()
    anchors = {}
  }
  form.oninput = (e) => {
    if (e.target.name.startsWith('pt')) countPoints()
    if (e.target.name.startsWith('lock')) {
      result = null
      button.hidden = true
      calculate.textContent = 'Recalculate'
      const id = e.target.name.slice(4)
      if (e.target.value === '') delete anchors[id]
      else anchors[id] = e.target.valueAsNumber
    } else {
      invalidate()
      if (e.target.name === 'asc') showPoints()
    }
  }
  el('photo').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    invalidate()
    for (const key of Object.keys(readings)) el(key).value = ''
    calculate.disabled = true
    e.target.disabled = true
    try {
      const data = await readPanel(file)
      for (const [k, v] of Object.entries(data)) el(k).value = v
      const count = Object.keys(data).length
      status.textContent = count + ' of 27 values read. Check level, ascension, points and stats.'
      status.className = 'sub good'
      form.querySelector('#observed').open = true
    } catch (err) {
      status.className = 'sub bad'
      status.textContent = err.message
    } finally {
      calculate.disabled = false
      e.target.disabled = false
      e.target.value = ''
    }
  }
  if (scan) {
    for (const [k,v] of Object.entries(scan)) el(k).value = v
    status.textContent = Object.keys(scan).length+' values read. Confirm ascension, points and Enrage.'
    status.className = 'sub good'
    form.querySelector('#observed').open = true
    form.querySelector('.drop').hidden = true
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    if (calculate.disabled) return
    for (const node of form.querySelectorAll('.conflict')) node.classList.remove('conflict')
    button.hidden = true
    output.replaceChildren()
    const p = structuredClone(base)
    p.level = el('level').valueAsNumber
    p.record = el('record').valueAsNumber
    p.asc = Number(el('asc').value)
    p.stats = names.map((_, i) => (el('pt' + i).disabled ? 0 : el('pt' + i).valueAsNumber))
    const observed = {}
    for (const k of Object.keys(readings)) if (el(k).value !== '') observed[k] = el(k).valueAsNumber
    const known = { ...anchors }
    if (el('keep')?.checked) for (const k of available(p)) if (p.up[k]) known[k] = p.up[k]
    try {
      const { fixed, pending, domains, conflicts } = infer(p, observed, {
        rage: el('rage').checked,
        known,
      })
      if (conflicts.length) {
        const locked = Object.keys(anchors).length
        form.querySelector('#observed').open = true
        output.innerHTML =
          '<p class="bad">Check ' +
          conflicts.map((k) => readings[k][0]).join(', ') +
          '. These values conflict with the model. Verify points, bonuses and Enrage.</p>' +
          '<button type="button" class="quiet" id="dismissStats">Clear flagged readings</button>' +
          (locked
            ? '<button type="button" class="quiet" id="retryKnown">Reset known levels</button>'
            : '')
        if (locked)
          document.getElementById('retryKnown').onclick = () => {
            anchors = {}
            form.requestSubmit()
          }
        for (const k of conflicts) el(k).classList.add('conflict')
        document.getElementById('dismissStats').onclick = () => {
          for (const k of conflicts) el(k).value = ''
          for (const input of form.querySelectorAll('.conflict')) input.classList.remove('conflict')
          form.requestSubmit()
        }
        return
      }
      const active = available(p)
      for (const k of Object.keys(p.up))
        if (!active.includes(Number(k)) && p.up[k])
          throw Error(
            'An existing upgrade would be locked. Check your level and ascension or start a new profile.',
          )
      const solved = active.filter((k) => k in fixed && !(k in known))
      const rows = active.filter((k) => pending.includes(k) || k in anchors)
      const list = rows
        .map((k) =>
          field('lock' + k, upgrades[k][0], anchors[k], upCap(p, k)).replace(
            'type="number"',
            'placeholder="' + range(domains[k]) + '" type="number"',
          ),
        )
        .join('')
      output.innerHTML =
        '<div class="counts"><strong>' +
        solved.length +
        ' inferred</strong><span>' +
        Object.keys(known).length +
        ' entered</span><span>' +
        pending.length +
        ' to check</span></div>' +
        (solved.length
          ? '<details><summary>Inferred upgrades</summary><table>' +
            solved
              .map(
                (k) =>
                  '<tr><td>' +
                  upgrades[k][0] +
                  '</td><td>' +
                  fixed[k] +
                  ' / ' +
                  upCap(p, k) +
                  '</td></tr>',
              )
              .join('') +
            '</table></details>'
          : '') +
        (pending.length
          ? '<p class="sub">Enter known levels to narrow the rest. Unresolved fields keep their previous values or zero.</p>'
          : '') +
        (rows.length ? '<div class="inputs">' + list + '</div>' : '')
      // Never replace unknowns with a plausible-looking value.
      Object.assign(p.up, fixed)
      p.pending = pending
      result = validate(p)
      button.hidden = false
      calculate.textContent = 'Recalculate'
    } catch (err) {
      output.textContent = err.message
    } finally {
      output.scrollIntoView({ block: 'start' })
    }
  }
  form.addEventListener(
    'invalid',
    (e) => {
      const panel = e.target.closest('details')
      if (panel) panel.open = true
    },
    true,
  )
  form.addEventListener('input', (e) => e.target.classList.remove('conflict'))
  button.onclick = () => {
    if (!result) return
    document.getElementById('dialog').close()
    apply(result)
  }
}
