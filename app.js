import { demo, external, parseSave, validate } from './profile.js'
import { player, budget, caps } from './player.js'
import { blockRange } from './engine.js'
import { editor } from './editor.js'
import { icon, symbol } from './icons.js'
import { keys, names, ores, blockIDs } from './tables.js'

const $ = (id) => document.getElementById(id)
const number = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const byTime = (n) => number(n, 2) + ' min'
const label = { push: 'Floor push', xp: 'XP', frag: 'Fragments', block: 'Cards & shards' }
const colors = ['#ff8a72', '#54d6ac', '#65baff', '#ba97ff', '#f6cd65', '#f598e6', '#a084d6']
const tier = (i) => 1 + Math.floor(i / 7)
function blockLabel(i) {
  const [first, last] = blockRange(i, p.asc)
  return ores[i % 7] + ' T' + tier(i) + ' · F' + first + (isFinite(last) ? '–' + last : '+')
}
const storage = 'iom-tools:archaeology:v1'
let p = demo(),
  saved = false,
  worker = null,
  started = 0,
  timer,
  notice,
  mode = 'normal',
  kind = 'push',
  draft,
  preview
let goal = { floor: 83, frag: 5, block: 12 }
try {
  const local = localStorage.getItem(storage)
  if (local) {
    p = validate(JSON.parse(local))
    saved = true
    goal.floor = Math.min(999, p.record + 1)
  }
} catch {
  notify('Saved data unavailable. Using an example.')
}
function notify(text) {
  $('toast').hidden = false
  $('toast').textContent = text
  clearTimeout(notice)
  notice = setTimeout(() => ($('toast').hidden = true), 4600)
}
function persist(next) {
  p = structuredClone(next)
  try {
    localStorage.setItem(storage, JSON.stringify(p))
    saved = true
  } catch {
    saved = false
    notify('Storage unavailable. Export JSON before closing.')
  }
  goal.floor = Math.min(999, p.record + 1)
}
function go(section) {
  if (location.hash === '#' + section) route()
  else location.hash = section
}
function header(profile = p) {
  const badge = profile.source
  $('hero').innerHTML =
    '<div class="heroTitle"><h1>Archaeology</h1><span class="badge"></span></div>' +
    '<div class="heroMeta"><span>Level <b>' +
    profile.level +
    '</b></span><span>Floor <b>' +
    profile.record +
    '</b></span><span>Ascension <b>' +
    ['0', 'I', 'II'][profile.asc] +
    '</b></span>' +
    '<a href="#game" title="Edit game" aria-label="Edit game">' +
    icon('edit') +
    '</a></div>'
  $('hero').querySelector('.badge').textContent = badge
}
for (const el of document.querySelectorAll('i[data-icon]')) el.outerHTML = icon(el.dataset.icon)
function exportData(profile) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ format: 'iom-tools/1', profile }, null, 2)], {
      type: 'application/json',
    }),
  )
  a.href = url
  a.download = 'IOM-Tools.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function edit(initial) {
  header(initial)
  const save = (next) => {
    persist(next)
    go('optimizer')
    if (saved) notify('Saved on this device')
  }
  draft = editor($('game'), initial, save, () => go('optimizer'), exportData, notify)
}
function route(imported) {
  const game = location.hash === '#game'
  if (worker) stop()
  header()
  $('navGame').classList.toggle('active', game)
  $('navOpt').classList.toggle('active', !game)
  $('optimizer').hidden = game
  $('game').hidden = !game
  draft = null
  if (game) edit(imported || p)
  else {
    controls()
    idle()
  }
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', () => route())
function modal(title, body) {
  $('sheet').innerHTML =
    '<div class="head"><h2>' +
    title +
    '</h2><button id="close" aria-label="Close">' +
    icon('close') +
    '</button></div>' +
    body
  $('close').onclick = () => $('dialog').close()
  if (!$('dialog').open) $('dialog').showModal()
}
$('about').onclick = () =>
  modal(
    'Model & credits',
    '<p>Push measures the chance of entering a floor before stamina runs out. Farming divides total rewards by total Archaeology minutes, including failed runs.</p><p>Cards & shards counts the chosen blocks. Actual drops depend on unlocks and chance. Dino changes idol caps only. Game speed is separate from Archaeology time.</p><p>Results are estimates. Supported inputs are listed in My Game. Stats exports omit the Archaeology build.</p><p>Independent community tool. Mining model adapted from lobogrande and contributors under MIT. Search inspired by CIFI Toolkit.</p><a class="link" href="./NOTICE.txt" target="_blank" rel="noopener">Source & license</a>',
  )
$('import').onclick = () => {
  modal(
    'Import JSON',
    '<label class="drop" id="drop">' +
      icon('upload') +
      'Choose a file<input type="file" id="file" accept=".json,.txt,application/json,text/plain"></label>' +
      '<textarea id="paste" aria-label="Paste game JSON" placeholder="Or paste your export here" spellcheck="false"></textarea>' +
      '<p class="sub">Read locally. Game stats keep your manual build. Full backups replace it.</p><p class="bad" role="alert" id="fail"></p>' +
      '<button class="primary full" id="review">Review import</button>',
  )
  async function load(file) {
    if (!file) return
    try {
      if (file.size > 5e6) throw Error('Choose a file under 5 MB.')
      $('paste').value = await file.text()
      review()
    } catch (e) {
      $('fail').textContent = e.message
    }
  }
  function review() {
    try {
      const next = parseSave($('paste').value, draft ? draft() : p)
      const partial = next.from.length > 0
      const msg = partial
        ? next.from.length +
          ' account value' +
          (next.from.length === 1 ? '' : 's') +
          ' found. Check your Arch level, record, upgrades and cards.'
        : 'Replace the current profile with this build?'
      const highlights = ['obelisk', 'hestia', 'hades', ...next.from]
        .filter((k, i, a) => next.from.includes(k) && a.indexOf(k) === i)
        .slice(0, 3)
      modal(
        'Review import',
        '<div class="summary">' +
          (partial
            ? highlights
                .map(
                  (k) =>
                    '<span>' +
                    external[k][0].replace(' level', '').replace(' idol', '') +
                    ' ' +
                    next.ext[k] +
                    '</span>',
                )
                .join('')
            : '<b>Level ' +
              next.level +
              '</b><span>Floor ' +
              next.record +
              '</span><span>Ascension ' +
              next.asc +
              '</span>') +
          '</div><p>' +
          msg +
          '</p>' +
          (next.adjusted ? '<p class="sub">' + next.adjusted + ' upgrade values capped.</p>' : '') +
          '<button class="primary full" id="accept">' +
          (partial ? 'Review in My Game' : 'Use this build') +
          '</button>',
      )
      $('accept').onclick = () => {
        $('dialog').close()
        if (partial) {
          if (worker) stop()
          history.replaceState(null, '', '#game')
          route(next)
          $('game').querySelector('h2').textContent = 'My Game · ' + next.source
        } else {
          persist(next)
          go('optimizer')
        }
      }
    } catch (e) {
      $('fail').textContent = e.message
    }
  }
  $('review').onclick = review
  $('file').onchange = (e) => load(e.target.files[0])
  $('drop').ondragover = (e) => e.preventDefault()
  $('drop').ondrop = (e) => {
    e.preventDefault()
    load(e.dataTransfer.files[0])
  }
}
function controls() {
  $('modes').innerHTML = Object.keys(label)
    .map(
      (k) =>
        '<button data-kind="' +
        k +
        '" aria-pressed="' +
        (k === kind) +
        '">' +
        symbol(k) +
        label[k] +
        '</button>',
    )
    .join('')
  let html = ''
  if (kind === 'push')
    html =
      '<label for="floor">Target floor</label><div class="step"><button id="down" aria-label="Lower floor">−</button><input id="floor" type="number" inputmode="numeric" min="1" max="999" value="' +
      goal.floor +
      '"><button id="up" aria-label="Raise floor">+</button></div>'
  if (kind === 'xp')
    html = '<label>Target</label><div class="fixed">' + icon('clock') + 'XP per Arch minute</div>'
  if (['frag', 'block'].includes(kind)) {
    const block = kind === 'block'
    const options = (block ? blockIDs : ores)
      .map((_, i) => i)
      .filter((i) =>
        block ? (p.asc === 2 || i < 21) && (p.asc || i % 7 !== 6) : i > 0 && (p.asc || i < 6),
      )
    if (!options.includes(goal[kind])) goal[kind] = options[0]
    html =
      '<label for="choice">' +
      (block ? 'Target block' : 'Fragment') +
      '</label><select id="choice">' +
      options
        .map(
          (i) =>
            '<option value="' +
            i +
            '" ' +
            (goal[kind] === i ? 'selected' : '') +
            '>' +
            (block ? blockLabel(i) : ores[i]) +
            '</option>',
        )
        .join('') +
      '</select>'
  }
  if (kind === 'block') html += '<p class="sub">Target blocks mined per Arch minute</p>'
  $('target').innerHTML = html
  if ($('floor')) {
    $('floor').oninput = () => {
      goal.floor = Number($('floor').value)
      idle()
    }
    for (const [id, d] of [
      ['up', 1],
      ['down', -1],
    ])
      $(id).onclick = () => {
        goal.floor = Math.min(999, Math.max(1, Math.round(goal.floor || 0) + d))
        $('floor').value = goal.floor
        idle()
      }
  }
  if ($('choice'))
    $('choice').onchange = (e) => {
      goal[kind] = Number(e.target.value)
      idle()
    }
}
$('modes').onclick = (e) => {
  const btn = e.target.closest('button')
  if (btn) {
    kind = btn.dataset.kind
    controls()
    idle()
  }
}
$('depth').onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  mode = btn.dataset.mode
  for (const b of $('depth').children) b.setAttribute('aria-pressed', b === btn)
}
const unit = () =>
  kind === 'push'
    ? 'Reach F' + goal.floor
    : kind === 'xp'
      ? 'XP / min'
      : kind === 'frag'
        ? ores[goal.frag] + ' / min'
        : ores[goal.block % 7] + ' T' + tier(goal.block) + ' blocks/min'
function value(v) {
  return kind === 'push' ? number(v * 100, 1) + '%' : number(v, v < 0.01 ? 5 : v < 10 ? 3 : 1)
}
function bars(stats, compare = false) {
  const cap = caps(p)
  return (
    '<div class="bars">' +
    names
      .map((name, i) => {
        if (!cap[i]) return ''
        const v = stats[i],
          old = p.stats[i],
          diff = v - old
        return (
          '<div class="bar" style="--color:' +
          colors[i] +
          '"><span>' +
          name +
          '</span><div class="track"><div style="width:' +
          (v * 100) / cap[i] +
          '%"></div></div><b>' +
          v +
          '</b>' +
          (compare
            ? '<small class="' +
              (diff > 0 ? 'good' : diff < 0 ? 'bad' : 'sub') +
              '">' +
              (diff > 0 ? '+' : '') +
              (diff || '–') +
              '</small>'
            : '') +
          '</div>'
        )
      })
      .join('') +
    '</div>'
  )
}
const tile = (ic, name, n) =>
  '<div>' + icon(ic) + '<div><small>' + name + '</small><strong>' + n + '</strong></div></div>'
function idle() {
  const a = player(p),
    spent = p.stats.reduce((s, v) => s + v, 0)
  $('out').innerHTML =
    '<div class="head"><h2>Current build</h2><a class="quiet" href="#game">' +
    icon('edit') +
    'Edit</a></div>' +
    '<div class="tiles">' +
    tile('bolt', 'Stamina', number(a.stamina)) +
    tile('sword', 'Damage', number(a.damage)) +
    tile('shield', 'Armor pen.', number(a.armorPen)) +
    '</div>' +
    '<div class="head barTitle"><h3>Stat allocation</h3><span class="sub">' +
    spent +
    ' / ' +
    budget(p) +
    ' points</span></div>' +
    bars(p.stats) +
    (spent < budget(p) ? '<p class="sub">' + (budget(p) - spent) + ' points unassigned</p>' : '')
}
function lock(running) {
  for (const el of document.querySelectorAll(
    '#controls button:not(#run),#controls input,#controls select,#import',
  ))
    el.disabled = running
  $('run').innerHTML = running ? 'Stop search' : icon('play') + 'Find best build'
  $('run').classList.toggle('stop', running)
}
function stop() {
  worker?.terminate()
  worker = null
  clearInterval(timer)
  lock(false)
  idle()
}
function clock() {
  if ($('time')) $('time').textContent = ((performance.now() - started) / 1000).toFixed(1) + ' s'
}
const steps = ['Explore', 'Neighbors', 'Finalists', 'Verify']
function searchView() {
  $('out').innerHTML =
    '<div class="head"><h2>Build search</h2><span id="time" class="sub"></span></div>' +
    '<div id="steps">' +
    steps.map((t) => '<span>' + t + '</span>').join('') +
    '</div>' +
    '<div id="matrix" aria-label="Builds in the search"></div>' +
    '<div id="progress"><div></div></div><div class="head"><strong id="stage"></strong><span id="left" class="sub"></span></div>' +
    '<div class="tiles live">' +
    tile('layers', 'Builds', '0') +
    tile('clock', 'Runs', '0') +
    tile('bolt', unit(), '–') +
    '</div>' +
    '<div class="key"><span>Testing</span><span>Leading</span><span>Earlier</span></div>'
  started = performance.now()
  clock()
  timer = setInterval(clock, 100)
}
function progress(r) {
  const grid = $('matrix'),
    tested = new Set(r.active.slice(0, r.done)),
    active = new Set(r.active)
  while (grid.children.length < r.count) grid.append(document.createElement('i'))
  Array.from(grid.children).forEach((dot, i) => {
    dot.className = r.top.includes(i)
      ? 'leader'
      : tested.has(i)
        ? 'tested'
        : active.has(i)
          ? 'queued'
          : ''
  })
  const tiles = $('out').querySelectorAll('.tiles strong')
  tiles[0].textContent = number(r.count)
  tiles[1].textContent = number(r.runs)
  tiles[2].textContent = r.leader ? value(r.leader.score) : '–'
  $('stage').textContent = steps[r.stage]
  $('left').textContent = r.done + ' / ' + r.active.length + ' builds'
  $('progress').firstElementChild.style.width = 25 * (r.stage + r.done / r.active.length) + '%'
  Array.from($('steps').children).forEach(
    (el, i) => (el.className = i === r.stage ? 'here' : i < r.stage ? 'done' : ''),
  )
}
function results(r) {
  const a = r.current,
    b = r.pick,
    changed = b.stats.some((v, i) => v !== p.stats[i])
  const change = (v) => (kind === 'push' ? number(100 * v, 1) + ' pp' : value(v) + ' / min')
  const duration = ((performance.now() - started) / 1000).toFixed(1)
  const none = Math.max(a.score, b.score) === 0
  const title = none
    ? kind === 'push'
      ? 'Floor not reached'
      : 'No yield observed'
    : r.better
      ? 'Recommended build'
      : 'Keep current build'
  const delta =
    kind === 'push'
      ? number(r.delta * 100, 1) + ' pp'
      : a.score
        ? number((100 * r.delta) / a.score, 1) + '%'
        : ''
  const msg = none
    ? kind === 'push'
      ? 'Try a lower floor or a deeper search.'
      : 'Try a different target or a deeper search.'
    : !changed
      ? 'Current split ranked first.'
      : !r.better
        ? 'No clear improvement on fresh runs.'
        : ''
  $('out').innerHTML =
    '<div class="head"><h2>' +
    title +
    '</h2><button id="copy" class="quiet">' +
    icon('copy') +
    'Copy</button></div>' +
    '<div class="scores"><div><small>Current</small><strong>' +
    value(a.score) +
    '</strong></div><div><small>' +
    (changed ? 'Candidate' : 'Retest') +
    '</small><strong>' +
    value(b.score) +
    '</strong></div><div><small>' +
    unit() +
    '</small><b class="' +
    (r.better ? 'good' : '') +
    '">' +
    (r.delta > 0 && delta ? '+' : '') +
    (delta || '–') +
    '</b></div></div>' +
    (msg ? '<p class="sub">' + msg + '</p>' : '') +
    '<div class="head barTitle"><h3>' +
    (changed ? 'Candidate' : 'Current') +
    ' allocation</h3><span class="sub">' +
    b.n +
    ' fresh runs each</span></div>' +
    bars(b.stats, true) +
    '<details><summary>Run comparison</summary><table><thead><tr><th>Metric</th><th>Current</th><th>Candidate</th></tr></thead><tbody>' +
    [
      ['Average floor', 'avg'],
      ['Peak floor', 'peak'],
      ['XP / min', 'xp'],
      ['Minutes / run', 'minutes'],
    ]
      .map(
        ([nm, k]) =>
          '<tr><td>' +
          nm +
          '</td><td>' +
          number(a[k], 2) +
          '</td><td>' +
          number(b[k], 2) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><p class="sub">Approx. 95% range for the change &nbsp; ' +
    change(r.delta - r.margin) +
    ' to ' +
    change(r.delta + r.margin) +
    '</p><p class="sub">Seed ' +
    r.seed +
    '</p></details>' +
    '<div class="head outcome"><span class="sub">' +
    r.count +
    ' builds · ' +
    number(r.runs) +
    ' runs · ' +
    duration +
    ' s</span>' +
    (r.better ? '<button class="primary" id="use">Use build</button>' : '') +
    '</div>'
  $('copy').onclick = async () => {
    const line =
      'IOM Tools · ' +
      (r.better ? 'Recommended' : 'Candidate') +
      ' · ' +
      unit() +
      ' · ' +
      value(b.score) +
      '\n' +
      keys.map((k, i) => k + ' ' + b.stats[i]).join(' / ')
    try {
      await navigator.clipboard.writeText(line)
      notify('Candidate copied')
    } catch {
      modal('Copy build', '<textarea readonly>' + line + '</textarea>')
    }
  }
  if ($('use'))
    $('use').onclick = () => {
      const old = p,
        target = goal.floor
      persist({ ...p, source: p.source === 'Example' ? 'Manual' : p.source, stats: b.stats })
      goal.floor = target
      header()
      controls()
      idle()
      $('out').insertAdjacentHTML(
        'beforeend',
        '<button id="undo" class="quiet">' + icon('undo') + 'Undo</button>',
      )
      $('undo').onclick = () => {
        persist(old)
        goal.floor = target
        header()
        controls()
        idle()
      }
    }
}
$('run').onclick = () => {
  if (worker) {
    stop()
    return
  }
  if (kind === 'push' && (!goal.floor || !$('floor').reportValidity())) {
    notify('Choose floor 1–999.')
    return
  }
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const current = worker
    worker.onmessage = ({ data }) => {
      if (current !== worker) return
      if (data.progress) return progress(data.progress)
      if (data.error) {
        stop()
        notify(data.error)
        return
      }
      worker.terminate()
      worker = null
      clearInterval(timer)
      lock(false)
      results(data.result)
    }
    worker.onerror = () => {
      if (current === worker) {
        stop()
        notify('Could not run the simulation. Reload and try again.')
      }
    }
    lock(true)
    searchView()
    if (window.innerWidth < 780) $('run').scrollIntoView({ block: 'start', behavior: 'smooth' })
    worker.postMessage({
      profile: p,
      goal: { kind, floor: goal.floor, index: goal[kind] },
      mode,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    })
  } catch (e) {
    stop()
    notify(e.message)
  }
}
route()
