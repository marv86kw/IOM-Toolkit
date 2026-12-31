import { fragmentIcon } from './icons.js'
import { ores } from './tables.js'
import { defaults, presets, checkWeights } from './scoring.js'

const storage = 'iom-tools:simulation:v1'
export function getPreferences() {
  try {
    const data = JSON.parse(localStorage.getItem(storage))
    if (['ticks', 'minutes'].includes(data?.basis)) {
      checkWeights(data.weights)
      const xpShare = Number.isInteger(data.xpShare) && data.xpShare >= 0 && data.xpShare <= 100 ? data.xpShare : defaults.xpShare
      return { basis: data.basis, weights: data.weights, xpShare }
    }
  } catch {}
  return structuredClone(defaults)
}

export function rememberSettings(next, notify) {
  try {
    localStorage.setItem(storage, JSON.stringify(next))
  } catch {
    notify('Settings apply to this tab only.')
  }
}

export function advanced(preferences, asc, modal, notify, save) {
  modal(
    'Simulation settings',
    '<form id="advancedForm"><label>Optimize farming yield per<select name="basis"><option value="ticks">1,000 ticks</option><option value="minutes">Archaeology minute</option></select></label>' +
      '<label>Fragment weights<select name="preset">' +
      [...Object.keys(presets), 'Custom'].map((k) => '<option>' + k + '</option>').join('') +
      '</select></label>' +
      '<div class="weights">' +
      ores
        .slice(1)
        .map(
          (k, i) =>
            '<label>' +
            fragmentIcon(i + 1) +
            k +
            '<input required type="number" name="w' +
            i +
            '" inputmode="decimal" min="0" max="1000" step="any"></label>',
        )
        .join('') +
      '</div>' +
      '<p class="sub">Efficiency adds up each fragment count × its weight. Dirt yields XP only. Balanced uses rounded weights based on tier 1 XP.</p>' +
      '<p role="alert" class="bad" id="weightError"></p><button class="primary full">Save settings</button></form>',
  )
  const form = document.getElementById('advancedForm')
  const { basis, preset } = form.elements
  basis.value = preferences.basis
  const fields = Array.from(form.querySelectorAll('input'))
  const fill = (v) => fields.forEach((el, i) => (el.value = v[i]))
  if (!asc) {
    fields[5].disabled = true
    fields[5].closest('label').hidden = true
  }
  fill(preferences.weights)
  preset.value =
    Object.keys(presets).find((k) => presets[k].every((v, i) => v === preferences.weights[i])) ||
    'Custom'
  preset.onchange = () => {
    if (preset.value !== 'Custom') fill(presets[preset.value])
  }
  for (const field of fields)
    field.oninput = () => {
      preset.value = 'Custom'
    }
  form.onsubmit = (e) => {
    e.preventDefault()
    const weights = fields.map((x) => Number(x.value))
    try {
      checkWeights(weights, asc)
    } catch (err) {
      document.getElementById('weightError').textContent = err.message
      return
    }
    const next = { basis: basis.value, weights, xpShare: preferences.xpShare ?? 50 }
    rememberSettings(next, notify)
    document.getElementById('dialog').close()
    save(next)
  }
}
