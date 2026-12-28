import { loadProfile } from './saved.js'
import { unit as objectiveName, target, iterations, maxSimulations } from './scoring.js'
import { getPreferences, advanced } from './settings.js'
import { projections } from './projections.js'
import { planner } from './plan-view.js'
import { external, parseSave } from './profile.js'
import { player, budget, caps } from './player.js'
import { blockRange } from './engine.js'
import { editor } from './editor.js'
import { jsonBox } from './intake.js'
import { icon, symbol } from './icons.js'
import { keys, names, ores, blockIDs } from './tables.js'

const $ = (id) => document.getElementById(id)
const number = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const label = { push: 'Floor push', xp: 'XP', frag: 'Fragments', block: 'Cards & shards' }
const colors = ['#ff8a72', '#54d6ac', '#65baff', '#ba97ff', '#f6cd65', '#f598e6', '#a084d6']
const tier = (i) => 1 + Math.floor(i / 7)
function blockLabel(i) {
  const [first, last] = blockRange(i, p.asc)
  return ores[i % 7] + ' T' + tier(i) + ' · F' + first + (isFinite(last) ? '–' + last : '+')
}
let notice
const { profile, saved: loaded, key: storage, seed, previous } = await loadProfile(notify)
let p = profile,
  saved = loaded,
  worker = null,
  started = 0,
  timer,
  mode = 'normal',
  kind = 'push',
  draft,
  preferences = getPreferences()
const goal = { frag: 0, block: 12 }
const historyByGoal = new Map()
const activeGoal = () => target(kind, goal[kind], preferences)
const resultKey = () => JSON.stringify(activeGoal())
function showCurrent() {
  const answer = historyByGoal.get(resultKey())
  if (answer) results(answer)
  else idle()
}
function notify(text) {
  $('toast').hidden = false
  $('toast').textContent = text
  clearTimeout(notice)
  notice = setTimeout(() => ($('toast').hidden = true), 4600)
}
function persist(next) {
  historyByGoal.clear()
  p = structuredClone(next)
  try {
    localStorage.setItem(storage, JSON.stringify(p))
    saved = true
  } catch {
    saved = false
    notify('Storage unavailable. Export JSON before closing.')
  }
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
  if (profile.source === 'Example' && location.hash !== '#game') {
    const start = document.createElement('a')
    start.className = 'start-profile'
    start.href = '#game'
    start.textContent = 'Set up My Game · JSON & screenshots →'
    $('hero').append(start)
  }
  if (profile.pending?.length) {
    const review = document.createElement('a')
    review.className = 'review-link'
    review.href = '#game'
    review.textContent = profile.pending.length + ' upgrades to check'
    $('hero').append(review)
  }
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
  draft = editor($('game'), initial, save, () => go('optimizer'), exportData, notify, modal, header)
}
let exitPlanner
function route(imported) {
  exitPlanner?.()
  exitPlanner = null
  const planning = location.hash === '#planner'
  const game = location.hash === '#game'
  if (worker) stop()
  header()
  $('navGame').classList.toggle('active', game)
  $('navOpt').classList.toggle('active', !game && !planning)
  $('navPlan').classList.toggle('active', planning)
  $('planner').hidden = !planning
  $('optimizer').hidden = game || planning
  $('game').hidden = !game
  draft = null
  if (game) edit(imported || p)
  else if (planning) {
    exitPlanner = planner($('planner'), p, {
      kind,
      goal,
      label,
      notify,
      modal,
      bars,
      blockLabel,
      preferences,
    })
  } else {
    controls()
    lock(false)
    showCurrent()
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
  $('dialog').scrollTop = 0
}
$('about').onclick = () =>
  modal(
    'Model & credits',
    '<p>Floor push maximizes the average floor reached before stamina runs out. Farming divides total rewards by ticks or Archaeology minutes, including failed digs. Each timed swing is one tick. Extra Quake and crosshair damage cost no extra ticks. Efficiency scores weighted fragments. Advanced changes the weights and yield unit.</p><p>Cards & shards counts the chosen blocks. Actual drops depend on unlocks and chance. Dino changes idol caps only. Game speed is separate from Archaeology time.</p><p>Results are estimates. Supported inputs are listed in My Game. Stats exports omit the Archaeology build.</p><p>Independent community tool. Mining model adapted from lobogrande and contributors under MIT. Search inspired by CIFI Toolkit.</p><a class="link" href="./NOTICE.txt" target="_blank" rel="noopener">Source & license</a>',
  )
$('import').onclick = () => {
  modal(
    'Import JSON',
    '<p class="sub">Export stats in the game, then paste from your clipboard.</p>' +
      jsonBox('paste') +
      '<p class="bad" role="alert" id="fail"></p>' +
      '<button class="primary full" id="review" disabled>Review import</button>' +
      '<label class="drop" id="drop">' +
      icon('upload') +
      'Open a backup or JSON file<input type="file" id="file" accept=".json,.txt,application/json,text/plain"></label>' +
      '<p class="sub">Game JSON adds bonuses. Add stats and cards in My Game, or restore a full IOM Tools backup.</p>' +
      (seed
        ? '<button class="outlined restore" id="restoreSeed">Starting build · Lv ' +
          seed.level +
          ' · F' +
          seed.record +
          '</button>'
        : '') +
      (previous
        ? '<button class="outlined restore" id="restorePrevious">Previous device build · Lv ' +
          previous.level +
          ' · F' +
          previous.record +
          '</button>'
        : ''),
  )
  $('paste').oninput = () => {
    $('fail').textContent = ''
    $('review').disabled = !$('paste').value.trim()
  }
  async function load(file) {
    if (!file) return
    try {
      if (file.size > 5e6) throw Error('Choose a file under 5 MB.')
      $('paste').value = await file.text()
      $('paste').oninput()
      review()
    } catch (e) {
      $('fail').textContent = e.message
    }
  }
  function review() {
    try {
      if ($('paste').value.length > 5e6) throw Error('Use a stats export under 5 MB.')
      const next = parseSave($('paste').value, draft ? draft.current() : p)
      const progress = next.source === 'Progress'
      const partial = progress || next.from.length > 0
      const msg = progress
        ? 'Update points, upgrades and included bonuses. Your own cards, speed pool and other settings stay in place.'
        : partial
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
          (partial && !progress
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
              '</span><span>Speed ' +
              number(next.speed) +
              '</span>') +
          '</div><p>' +
          msg +
          '</p>' +
          (next.priorObelisk !== undefined
            ? '<p class="sub">Ascension raises OB' + next.priorObelisk + ' to OB66. Check reward claims in My Game.</p>'
            : '') +
          (next.adjusted ? '<p class="sub">' + next.adjusted + ' upgrade values capped.</p>' : '') +
          '<button class="primary full" id="accept">' +
          (partial ? 'Review in My Game' : 'Use this build') +
          '</button>',
      )
      $('accept').onclick = () => {
        $('dialog').close()
        if (partial) {
          if (worker) stop()
          if (draft) draft.importBonuses(next)
          else {
            history.replaceState(null, '', '#game')
            route(next)
          }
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
  for (const [id, data] of [
    ['restoreSeed', seed],
    ['restorePrevious', previous],
  ])
    if (data)
      $(id).onclick = () => {
        $('paste').value = JSON.stringify({ format: 'iom-tools/1', profile: data })
        review()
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
  if (['frag', 'block'].includes(kind)) {
    const block = kind === 'block'
    const options = (block ? blockIDs : ores)
      .map((_, i) => i)
      .filter((i) => (block ? (p.asc === 2 || i < 21) && (p.asc || i % 7 !== 6) : p.asc || i < 6))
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
            (block ? blockLabel(i) : i ? ores[i] : 'Efficiency') +
            '</option>',
        )
        .join('') +
      '</select>'
  }
  if (kind === 'frag' && goal.frag === 0)
    html +=
      '<p class="sub">Weighted fragments ' +
      (preferences.basis === 'ticks' ? 'per 1,000 ticks' : 'per Arch minute') +
      '</p>'
  if (kind === 'block')
    html +=
      '<p class="sub">Target blocks ' +
      (preferences.basis === 'ticks' ? 'per 1,000 ticks' : 'per Arch minute') +
      '</p>'
  $('target').hidden = !html
  $('target').innerHTML = html
  if ($('choice'))
    $('choice').onchange = (e) => {
      goal[kind] = Number(e.target.value)
      controls()
      showCurrent()
    }
}
$('modes').onclick = (e) => {
  const btn = e.target.closest('button')
  if (btn) {
    kind = btn.dataset.kind
    controls()
    showCurrent()
  }
}
$('depth').onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  mode = btn.dataset.mode
  setSamples(iterations[mode])
  for (const b of $('depth').children) b.setAttribute('aria-pressed', b === btn)
}
const unit = () => objectiveName(activeGoal())
function setSamples(value, typing = false) {
  if (!typing) $('iterations').value = value
  if (!(value >= 100 && value <= 20000 && Number.isInteger(value))) {
    $('samplePlan').textContent = 'Use 100–20,000'
    return
  }
  $('precision').value = value
  $('samplePlan').textContent = 'Up to ' + number(maxSimulations(mode, value)) + ' simulations'
}
$('iterations').oninput = (e) => setSamples(+e.target.value, true)
$('precision').oninput = (e) => setSamples(+e.target.value)
setSamples(iterations[mode])
$('advanced').onclick = () =>
  advanced(preferences, p.asc, modal, notify, (next) => {
    preferences = next
    historyByGoal.clear()
    controls()
    idle()
  })
function value(v) {
  return kind === 'push' ? number(v, 2) : number(v, v < 0.01 ? 5 : v < 10 ? 3 : 1)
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
    '<div class="pool"><span>Speed pool <b>' +
    number(p.speed) +
    '</b></span><span>Infernal cards <b>' +
    Object.values(p.cards).filter((v) => v === 4).length +
    '</b></span></div>' +
    '<a class="planLink" href="#planner">' +
    icon('layers') +
    'Plan upgrades</a>' +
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
  showCurrent()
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
    tile('clock', 'Simulations', '0') +
    tile('bolt', unit(), '–') +
    '</div>' +
    '<div class="key"><span>Tested</span><span>Leading</span><span>Earlier</span></div><div class="head simCounts"><span id="simCount"></span><span id="tickCount"></span></div><div id="liveSplit"></div>'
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
  $('simCount').textContent =
    number(r.stageRuns) + ' / ' + number(r.active.length * r.perBuild) + ' sims'
  $('tickCount').textContent = number(r.ticks) + ' ticks'
  if (r.leader) {
    $('liveSplit').innerHTML =
      '<h3>Stage leader</h3><div class="miniBars">' +
      r.leader.stats
        .map(
          (n, i) =>
            '<div style="--bar:' +
            colors[i] +
            '"><i style="height:' +
            Math.round((40 * n) / Math.max(1, caps(p)[i])) +
            'px"></i><b>' +
            n +
            '</b><small>' +
            keys[i] +
            '</small></div>',
        )
        .join('') +
      '</div>'
  }
  $('progress').firstElementChild.style.width =
    25 * (r.stage + r.stageRuns / (r.active.length * r.perBuild)) + '%'
  Array.from($('steps').children).forEach(
    (el, i) => (el.className = i === r.stage ? 'here' : i < r.stage ? 'done' : ''),
  )
}
function results(r) {
  const a = r.current,
    b = r.pick,
    changed = b.stats.some((v, i) => v !== p.stats[i])
  const change = (v) =>
    kind === 'push'
      ? number(v, 2) + ' floors'
      : value(v) + (r.goal.basis === 'ticks' ? ' / 1k ticks' : ' / min')
  const duration = r.duration
  const none = Math.max(a.score, b.score) === 0
  const title = none ? 'No yield observed' : r.better ? 'Recommended build' : 'Keep current build'
  const delta =
    kind === 'push' ? number(r.delta, 2) : a.score ? number((100 * r.delta) / a.score, 1) + '%' : ''
  const msg = none
    ? 'No matching rewards in the verification simulations.'
    : !changed
      ? 'Current split ranked first.'
      : !r.better
        ? 'No clear improvement on fresh simulations.'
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
    number(b.n) +
    ' iterations each</span></div>' +
    bars(b.stats, true) +
    '<section id="projected"></section>' +
    '<details><summary>Search details</summary><p class="sub">Approx. 95% range for the change &nbsp; ' +
    change(r.delta - r.margin) +
    ' to ' +
    change(r.delta + r.margin) +
    '</p><p class="sub">' +
    number(r.ticks) +
    ' simulated ticks · Seed ' +
    r.seed +
    '</p></details>' +
    '<a class="planLink" href="#planner">' +
    icon('layers') +
    'Plan upgrades from saved build</a>' +
    '<div class="head outcome"><span class="sub">' +
    r.count +
    ' builds · ' +
    number(r.runs) +
    ' simulations · ' +
    duration +
    ' s</span>' +
    (r.better ? '<button class="primary" id="use">Use build</button>' : '') +
    '</div>'
  projections($('projected'), p, r, preferences)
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
      const old = p
      persist({ ...p, source: p.source === 'Example' ? 'Manual' : p.source, stats: b.stats })
      header()
      controls()
      idle()
      $('out').insertAdjacentHTML(
        'beforeend',
        '<button id="undo" class="quiet">' + icon('undo') + 'Undo</button>',
      )
      $('undo').onclick = () => {
        persist(old)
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
  if (!$('iterations').reportValidity()) return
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
      data.result.duration = ((performance.now() - started) / 1000).toFixed(1)
      historyByGoal.set(resultKey(), data.result)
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
      goal: activeGoal(),
      iterations: Number($('iterations').value),
      mode,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    })
  } catch (e) {
    stop()
    notify(e.message)
  }
}
route()
