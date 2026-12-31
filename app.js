import { helpButton } from './intake.js'
import { openComparison, comparisonLabel } from './compare.js'
import { modelGuide } from './model-guide.js'
import { saveBaseline, baselineOf } from './baselines.js'
import { loadProfile, saveProfile } from './saved.js'
import { unit as objectiveName, target, iterations, maxSimulations } from './scoring.js'
import { getPreferences, advanced, rememberSettings } from './settings.js'
import { projections, recordComparison, stageReport } from './projections.js'
import { dinoView, dinoWorker } from './dino-view.js'
import { planner } from './plan-view.js'
import { player, budget, caps } from './player.js'
import { blockRange } from './engine.js'
import { editor } from './editor.js'
import { icon, symbol } from './icons.js'
import { keys, names, ores, blockIDs } from './tables.js'

const $ = (id) => document.getElementById(id)
const number = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const label = { push: 'Stage push', xp: 'XP', frag: 'Fragments', block: 'Cards & shards', blend: 'XP + fragments' }
const choices = { frag: 'Fragments', xp: 'XP', blend: 'Blend', push: 'Stage', block: 'Blocks', dino: 'Dino Quest' }
const colors = ['#ff8a72', '#54d6ac', '#65baff', '#ba97ff', '#f6cd65', '#f598e6', '#a084d6']
const tier = (i) => 1 + Math.floor(i / 7)
function blockLabel(i) {
  const [first, last] = blockRange(i, p.asc)
  return ores[i % 7] + ' T' + tier(i) + ' · S' + first + (isFinite(last) ? '–' + last : '+')
}
let notice
const loaded = await loadProfile(notify)
let p = loaded.profile,
  revision = loaded.revision,
  saveWarning = loaded.message,
  worker = null,
  started = 0,
  timer,
  mode = 'normal',
  kind = 'push',
  preferences = getPreferences()
const goal = { frag: 0, block: 12 }
const historyByGoal = new Map()
const activeGoal = () => kind === 'dino' ? { kind } : target(kind, goal[kind], preferences)
const resultKey = () => JSON.stringify(activeGoal())
let displayedBuild, appliedBuild
$('compareDig').onclick = () => openComparison({
  profile: p, result: kind === 'dino' ? null : historyByGoal.get(resultKey()), displayed: displayedBuild,
  applied: appliedBuild, modal,
})
function showCurrent() {
  const answer = historyByGoal.get(resultKey())
  if (kind === 'dino' && answer) {
    dinoView($('out'), p, answer, {bars, icon, apply: useBuild, copy: copyDino})
  } else if (answer) results(answer)
  else idle()
}
function notify(text) {
  $('toast').hidden = false
  $('toast').textContent = text
  clearTimeout(notice)
  notice = setTimeout(() => ($('toast').hidden = true), 4600)
}
function persist(next) {
  try {
    revision = saveProfile(next, revision)
  } catch (err) {
    saveWarning = err.message
    gameEditor?.warn(saveWarning)
    notify(saveWarning)
    return false
  }
  saveWarning = ''
  historyByGoal.clear()
  appliedBuild = null
  p = structuredClone(next)
  return true
}
function go(section) {
  if (location.hash === '#' + section) route()
  else location.hash = section
}
function header(profile = p) {
  const badge = /^v?\d+\./.test(profile.source) ? 'Game ' + profile.source : profile.source
  comparisonLabel(p)
  $('hero').classList.toggle('game-heading', location.hash === '#game')
  $('hero').innerHTML =
    '<div class="heroTitle"><h1>' +
    (location.hash === '#game'
      ? 'My Game'
      : location.hash === '#planner'
        ? 'Planner'
        : 'Archaeology') +
    '</h1><span class="badge"></span></div>' +
    '<div class="heroMeta"><span>Level <b>' +
    profile.level +
    '</b></span><span>Record <b>' +
    profile.record +
    '</b></span><span>Ascension <b>' +
    ['0', 'I', 'II'][profile.asc] +
    '</b></span>' +
    '<a href="#game" title="Edit game" aria-label="Edit game">' +
    icon('edit') +
    '</a></div>'
  $('hero').querySelector('.badge').textContent = badge
  if (location.hash === '#game') {
    // Level, record and ascension are editable in the first panel.
    $('hero').querySelector('.heroMeta').remove()
    $('hero').querySelector('.badge').hidden = true
  }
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
    review.textContent = profile.pending.length + (profile.pending.length === 1 ? ' upgrade' : ' upgrades') + ' to check'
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
let gameEditor,
  openImport = false,
  saveTarget
function leaveEditor(url = '#optimizer') {
  gameEditor?.releaseImages()
  gameEditor = null
  location.href = url
}
function edit(initial) {
  header(initial)
  const save = (next) => {
    delete next.exampleBuild
    if (!persist(next)) return false
    leaveEditor(saveTarget)
    notify('Saved in this browser')
    return true
  }
  gameEditor = editor(
    $('game'),
    initial,
    save,
    () => askToLeave('#optimizer'),
    exportData,
    notify,
    modal,
    header,
    openImport,
    saveWarning,
  )
  openImport = false
}

function askToLeave(url) {
  if (!gameEditor.dirty()) return leaveEditor(url)
  if ($('dialog').open) return
  modal(
    'Save changes?',
    `<p>Your game has unsaved edits.</p>
    <div class="draft-actions">
      <button id="stayGame" class="quiet">Keep editing</button>
      <button id="discardGame" class="quiet">Discard</button>
      <button id="saveAndLeave" class="primary">Save game</button>
    </div>`,
  )
  $('stayGame').onclick = () => $('dialog').close()
  $('discardGame').onclick = () => {
    $('dialog').close()
    leaveEditor(url)
  }
  $('saveAndLeave').onclick = () => {
    $('dialog').close()
    saveTarget = url
    try {
      $('game').requestSubmit()
    } finally {
      saveTarget = undefined
    }
  }
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href]')
  if (
    !gameEditor ||
    !link ||
    link.target ||
    link.hasAttribute('download') ||
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    e.button
  )
    return
  if (link.href === location.href) {
    if (link.id === 'navGame') gameEditor.home()
    return
  }
  e.preventDefault()
  askToLeave(link.href)
})
window.addEventListener('beforeunload', (e) => {
  if (!gameEditor?.dirty() && !document.querySelector('dialog[open] #setup')) return
  e.preventDefault()
  e.returnValue = true
})
let exitPlanner, temporaryBasis
function route() {
  if (gameEditor) {
    if (location.hash === '#game') return
    if ($('dialog').open) {
      history.replaceState(history.state, '', '#game')
      return
    }
    if (gameEditor.dirty()) {
      const next = location.href
      history.replaceState(history.state, '', '#game')
      askToLeave(next)
      return
    }
    gameEditor.releaseImages()
    gameEditor = null
  }
  exitPlanner?.()
  exitPlanner = null
  // Old quest links open the same optimizer, including after a My Game edit.
  if (location.hash === '#dino') {
    kind = 'dino'
    history.replaceState(history.state, '', '#optimizer')
  }
  const planning = location.hash === '#planner'
  const game = location.hash === '#game'
  if (worker) stop()
  if ((planning || game) && temporaryBasis) {
    preferences = { ...preferences, basis: temporaryBasis }
    temporaryBasis = null
  }
  header()
  $('navGame').classList.toggle('active', game)
  $('navOpt').classList.toggle('active', !game && !planning)
  $('navPlan').classList.toggle('active', planning)
  $('planner').hidden = !planning
  $('optimizer').hidden = game || planning
  $('game').hidden = !game
  if (game) edit(p)
  else if (planning) {
    exitPlanner = planner($('planner'), p, {
      kind: kind === 'dino' ? 'push' : kind,
      goal,
      label,
      notify,
      modal,
      bars,
      blockLabel,
      preferences,
      searchFor(role) {
        kind = role === 'push' ? 'push' : 'frag'
        if (kind === 'frag') {
          goal.frag = 0
          if (preferences.basis !== 'ticks') {
            temporaryBasis = preferences.basis
            preferences = { ...preferences, basis: 'ticks' }
            notify('Using ticks for this planner baseline.')
          }
        }
        go('optimizer')
      },
    })
  } else {
    controls()
    lock(false)
    showCurrent()
  }
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', () => route())
// Release temporary images and draft controls when a dialog is dismissed.
// A previous close event may arrive after another dialog has already opened.
$('dialog').addEventListener('close', () => {
  if (!$('dialog').open) $('sheet').replaceChildren()
})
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
$('about').onclick = () => modal('Model & credits', modelGuide(mode, Number($('iterations').value)))
$('import').onclick = () => {
  // Keep any unfinished paste, corrections and screenshots in this draft.
  if (location.hash !== '#game') {
    openImport = true
    go('game')
  } else {
    gameEditor?.startImport()
  }
}
const dinoDigs = {quick:250, normal:600, deep:2000}
const sampleSettings = {normal: {mode: 'normal', n: 1000}, dino: {mode: 'normal', n: 600}}
let activeSamples = 'normal'
function controls() {
  const quest = kind === 'dino'
  const group = quest ? 'dino' : 'normal'
  if (group !== activeSamples) {
    sampleSettings[activeSamples] = {mode, n: $('iterations').value}
    activeSamples = group
    const limit = quest ? 10000 : 20000
    $('iterations').max = $('precision').max = limit
    $('maxSamples').textContent = number(limit)
    $('depthTitle').textContent = quest ? 'Verification' : 'Search depth'
    document.querySelector('label[for=iterations]').textContent = quest ? 'Digs per build' : 'Iterations per final build'
    mode = sampleSettings[group].mode
    for (const b of $('depth').children) b.setAttribute('aria-pressed', b.dataset.mode === mode)
    setSamples(sampleSettings[group].n === '' ? '' : +sampleSettings[group].n)
  }
  $('advanced').hidden = quest
  $('dn-quick').hidden = !quest
  $('run').innerHTML = icon('play') + (quest ? 'Find Dino build' : 'Find best build')

  $('modes').innerHTML = Object.keys(choices)
    .map(
      (k) =>
        '<button data-kind="' +
        k +
        '" aria-pressed="' +
        (k === kind) +
        '">' +
        symbol(k) +
        choices[k] +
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
  if (kind === 'blend') {
    const xp = preferences.xpShare
    const names = ores.slice(1, p.asc ? 7 : 6)
    html = `<div class="blend">
      <div class="head"><label for="xpShare">XP priority</label><button class="quiet" id="blendWeights">Edit frag weights</button></div>
      <div class="mixLabels"><b id="mixFrag"></b><b id="mixXp"></b></div>
      <input id="xpShare" type="range" min="0" max="100" step="1" value="${xp}">
      <div class="rarities">${names.map((s,i)=>'<span>'+s+' <b>×'+preferences.weights[i]+'</b></span>').join('')}</div>
      <details><summary>How the balance works</summary>
        <p class="sub">At 50/50, a 1% improvement in XP counts as much as a 1% improvement in weighted fragments. Move to either end to focus on one reward. Rates use ${preferences.basis==='ticks'?'1,000 ticks':'one Archaeology minute'}.</p>
        <p class="sub">Each fragment count is multiplied by its rarity weight. We combine the two rates using a weighted geometric mean. Set a weight to zero to ignore a rarity.</p></details>
    </div>`
  }
  $('target').hidden = !html
  $('target').innerHTML = html
  if (kind === 'blend') {
    const slide=$('xpShare')
    const explain=()=>{
      const xp=+slide.value
      $('mixXp').textContent=xp+'% XP'
      $('mixFrag').textContent=(100-xp)+'% fragments'
      slide.setAttribute('aria-valuetext', xp+'% XP, '+(100-xp)+'% fragments')
    }
    slide.oninput=()=>{
      preferences={...preferences,xpShare:+slide.value}
      explain()
      showCurrent()
    }
    slide.onchange=()=>rememberSettings(temporaryBasis ? {...preferences,basis:temporaryBasis} : preferences, notify)
    $('blendWeights').onclick=()=>$('advanced').click()
    explain()
  }
  if ($('choice'))
    $('choice').onchange = (e) => {
      goal[kind] = Number(e.target.value)
      controls()
      showCurrent()
    }
}
$('modes').onclick = (e) => {
  const btn = e.target.closest('button')
  if (btn && !worker && btn.dataset.kind !== kind) {
    kind = btn.dataset.kind
    controls()
    $('modes').querySelector('[aria-pressed=true]').focus({preventScroll:true})
    showCurrent()
  }
}
$('depth').onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  mode = btn.dataset.mode
  setSamples((kind === 'dino' ? dinoDigs : iterations)[mode])
  for (const b of $('depth').children) b.setAttribute('aria-pressed', b === btn)
}
const unit = () => objectiveName(activeGoal())
function setSamples(value, typing = false) {
  if (!typing) $('iterations').value = value
  if (!(value >= 100 && value <= +$('iterations').max && Number.isInteger(value))) {
    $('samplePlan').textContent = '100 to ' + $('maxSamples').textContent
    return
  }
  $('precision').value = value
  $('samplePlan').textContent = kind === 'dino' ? '' : 'Up to ' + number(maxSimulations(mode, value)) + ' simulations'
}
$('iterations').oninput = (e) => setSamples(+e.target.value, true)
$('precision').oninput = (e) => setSamples(+e.target.value)
setSamples((kind === 'dino' ? dinoDigs : iterations)[mode])
$('advanced').onclick = () =>
  advanced(preferences, p.asc, modal, notify, (next) => {
    temporaryBasis = null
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
    '<div class="pool"><span>Speed Mod Pool ' + helpButton('speed') + ' <b>' +
    number(p.speed) +
    '</b></span><span>Total Infernal Cards ' + helpButton('infernal') + ' <b>' +
    (p.ext.totalInf || p.from.includes('totalInf') || p.totalInfChecked ? number(p.ext.totalInf) : 'Not entered') +
    '</b></span><span>Archaeology Infernals <b>' +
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
  $('run').innerHTML = running ? 'Stop search' : icon('play') + (kind === 'dino' ? 'Find Dino build' : 'Find best build')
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
      '<h3>Search leader</h3><div class="miniBars">' +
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
function blendDetails(r) {
  const {goal:g,current:a,pick:b}=r
  const rate=(row,kind)=> (kind==='xp'?row.xpPerRun:
      row.loot.slice(1).reduce((acc,n,i)=>acc+n*g.weights[i],0)) / row.exposure
  const piece = (kind,label) => {
    const x=rate(a,kind),y=rate(b,kind)
    const delta=x?100*(y/x-1):0
    const change=x?(delta>0?'+':'')+number(delta,1)+'%':y?'New yield':'—'
    return `<div><small>${label}</small><b class="${delta<0?'bad':'good'}">${change}</b><span>${value(x)} → ${value(y)}</span></div>`
  }
  return `<div class="mixComparison">
    <p>${g.xpShare}% XP · ${100-g.xpShare}% fragments <small>per ${g.basis==='ticks'?'1,000 ticks':'Arch minute'}</small></p>
    ${piece('xp','Arch XP')}${piece('frag','Weighted fragments')}</div>`
}
function results(r) {
  const a = r.current,
    b = r.pick,
    changed = b.stats.some((v, i) => v !== p.stats[i])
  const change = (v) =>
    kind === 'push'
      ? number(v, 2) + ' stages'
      : kind === 'blend' ? value(v) + ' blend points' : value(v) + (r.goal.basis === 'ticks' ? ' / 1k ticks' : ' / min')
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
    (kind === 'push' ? 'Stage change' : kind === 'blend' ? 'Blend change' : unit()) +
    '</small><b class="' +
    (r.better ? 'good' : '') +
    '">' +
    (r.delta > 0 && delta ? '+' : '') +
    (delta || '–') +
    '</b></div></div>' +
    (kind === 'blend' ? blendDetails(r) : '') +
    (kind === 'push' ? '<section id="stageOdds"></section>' : recordComparison(p.record, b)) +
    (msg ? '<p class="sub">' + msg + '</p>' : '') +
    '<div class="head barTitle"><h3 id="allocationTitle"></h3><span class="sub">' +
    number(b.n) +
    ' iterations each</span></div>' +
    '<div id="resultBars"></div>' +
    (r.better && r.tied
      ? '<p class="sub">Two finalists performed similarly. Either split may work.</p>'
      : '') +
    '<section id="projected"></section>' +
    '<button id="checkBuild" aria-haspopup="dialog" type="button">' + icon('upload') +
    '<span><b>Compare with a run</b><small></small></span><span aria-hidden="true">›</span></button>' +
    '<details><summary>Search details</summary><p class="sub">Approx. 95% range for the change &nbsp; ' +
    change(r.delta - r.margin) +
    ' to ' +
    change(r.delta + r.margin) +
    '</p><p class="sub">' +
    number(r.ticks) +
    ' simulated ticks · Seed ' +
    r.seed +
    '</p><p class="sub">Compared ' +
    r.verified +
    ' alternatives with your build on fresh digs. XP, loot and Gleaming bonuses use their expected values. Combat and stamina are sampled.</p>' +
    '<button class="quiet" id="independent">Run with a different seed</button></details>' +
    '<a class="planLink" href="#planner">' +
    icon('layers') +
    (baselineOf(r, p) ? 'Use this baseline in Planner' : 'Open upgrade planner') +
    '</a>' +
    '<div class="head outcome"><span class="sub">' +
    r.count +
    ' builds · ' +
    number(r.runs) +
    ' simulations · ' +
    duration +
    ' s</span>' +
    (r.better ? '<button class="primary" id="use">Use build</button>' : '') +
    '</div>'
  $('checkBuild').onclick = () => $('compareDig').click()
  comparisonLabel(p)
  $('independent').onclick = () => runSearch(crypto.getRandomValues(new Uint32Array(1))[0])
  let displayed, buildName
  function displayBuild(showCandidate) {
    displayed = showCandidate ? b : a
    displayedBuild = displayed
    buildName = showCandidate ? (r.better ? 'Recommended' : 'Candidate') : 'Current'
    $('allocationTitle').textContent = buildName + ' allocation'
    $('resultBars').innerHTML = bars(displayed.stats, true)
    if ($('use')) $('use').hidden = !showCandidate
    const period = $('projected').querySelector('select')?.value ?? preferences.basis
    projections($('projected'), p, r, { ...preferences, basis: period }, displayed)
  }
  if (kind === 'push') {
    const box = $('stageOdds')
    box.innerHTML =
      '<div class="odds-head"><h3>Stage odds</h3>' +
      (changed
        ? '<div role="group" aria-label="View stage odds"><button type="button">Current</button><button type="button">' +
          (r.better ? 'Recommended' : 'Candidate') +
          '</button></div>'
        : '<small>Current build</small>') +
      '</div><div id="oddsBody" aria-live="polite"></div>'
    const buttons = box.querySelectorAll('button')
    const select = (i) => {
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)))
      displayBuild(i === 1)
      $('oddsBody').innerHTML = stageReport(p.record, displayed)
      $('out').querySelector('.planLink').lastChild.textContent =
        'Open Planner · ' + (r.better ? 'recommended' : 'current') + ' build'
    }
    buttons.forEach((button, i) => (button.onclick = () => select(i)))
    select(r.better ? 1 : 0)
  } else displayBuild(changed)
  $('copy').onclick = async () => {
    const odds = displayed.stageOdds
    const line =
      'IOM Tools · ' +
      buildName +
      ' · ' +
      unit() +
      ' · ' +
      value(displayed.score) +
      (kind==='blend' ? ' · '+r.goal.xpShare+'% XP · weights '+r.goal.weights.slice(0,p.asc?6:5).join('/')+' · '+(r.goal.basis==='ticks'?'per 1k ticks':'per minute') : '') +
      '\n' +
      keys.map((k, i) => k + ' ' + displayed.stats[i]).join(' / ') +
      (odds
        ? '\nMost likely S' +
          odds.modes.join(' / S') +
          ' · Top 10% S' +
          odds.top +
          ' · Peak S' +
          odds.peak +
          ' in ' +
          number(odds.n) +
          ' digs'
        : '')
    try {
      await navigator.clipboard.writeText(line)
      notify(buildName + ' build copied')
    } catch {
      modal('Copy build', '<textarea readonly>' + line + '</textarea>')
    }
  }
  if ($('use')) $('use').onclick = () => useBuild(b.stats, b)
}
function useBuild(stats, prediction = null) {
  const old = p
  if (!persist({ ...p, ...(p.source === 'Example' ? {source: 'Manual', exampleBuild: true} : {}), stats })) return
  appliedBuild = prediction
  header()
  controls()
  idle()
  $('out').insertAdjacentHTML('beforeend','<button id="undo" class="quiet">' + icon('undo') + 'Undo</button>')
  $('undo').onclick = () => {
    if (!persist(old)) return
    header()
    controls()
    idle()
  }
}
async function copyDino(row) {
  const line = 'Dino Quest · ' + row.stats.filter((v,i)=>caps(p)[i]).join('/') + ' · ' + number(row.rate,3) + ' XP / 1k ticks'
  try { await navigator.clipboard.writeText(line); notify('Build copied') }
  catch { modal('Copy build', '<textarea readonly></textarea>'); $('sheet').querySelector('textarea').value=line }
}
$('dn-quick').onclick = () => runSearch(21670, true)
$('run').onclick = () => runSearch(27013)
function runSearch(seed, only = false) {
  if (worker) {
    stop()
    return
  }
  if (!$('iterations').reportValidity()) return
  try {
    const quest = kind === 'dino'
    worker = quest ? dinoWorker() : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const current = worker
    worker.onmessage = ({ data }) => {
      if (current !== worker) return
      if (data.status) { $('dn-phase').textContent = data.status; return }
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
      if (!quest) saveBaseline(p, baselineOf(data.result, p))
      historyByGoal.set(resultKey(), data.result)
      showCurrent()
      if (quest && window.innerWidth < 780) $('out').scrollIntoView({block:'start'})
    }
    worker.onerror = () => {
      if (current === worker) {
        stop()
        notify('Could not run the simulation. Reload and try again.')
      }
    }
    lock(true)
    if (quest) {
      $('out').innerHTML = '<div class="head"><h2>Dino Quest</h2><span id="time" class="sub"></span></div><progress class="dn-progress"></progress><div role="status" id="dn-phase">Simulating digs</div>'
      started = performance.now()
      clock()
      timer = setInterval(clock, 100)
    } else searchView()
    if (window.innerWidth < 780) $('run').scrollIntoView({ block: 'start', behavior: 'smooth' })
    worker.postMessage(quest ? { profile:p, only, n:Number($('iterations').value), seed:21670 } : {
      profile: p,
      goal: activeGoal(),
      iterations: Number($('iterations').value),
      mode,
      seed,
    })
  } catch (e) {
    stop()
    notify(e.message)
  }
}
route()
if (new URLSearchParams(location.search).has('model')) {
  $('about').click()
  $('dialog').addEventListener(
    'close',
    () => {
      const url = new URL(location.href)
      url.searchParams.delete('model')
      history.replaceState(history.state, '', url)
    },
    { once: true },
  )
}
