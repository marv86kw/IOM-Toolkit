import { helpButton } from './intake.js'
import { loadBaselines, saveBaseline, profileKey } from './baselines.js'
import {
  ticks,
  rotationFields,
  baselineHTML,
  routeSteps,
  rotationHTML,
  rotationText,
} from './route-view.js'
import { target, unit } from './scoring.js'
import { icon, symbol, fragmentIcon } from './icons.js'
import { keys, names, upgrades, ores, blockIDs } from './tables.js'
import { nextBuys, levelXP } from './costs.js'

const currencies = ['Gems', ...ores.slice(1)]
const number = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const amount = (n) => number(n >= 1000 ? Math.ceil(n - 1e-8) : n, 2)
const planUnit = (goal) => unit(goal).replace('1k', '1K')
const price = (t) => amount(t.cost)
const title = (t) => upgrades[t.id][0] + ' · Lv ' + t.rank
const cost = (t) => fragmentIcon(t.currency) + price(t) + ' ' + currencies[t.currency]
function improvement(t, goal) {
  if (t.delta === undefined) return '—'
  const relative = goal.kind !== 'push' && t.before > 0
  const amount = relative ? (100 * t.delta) / t.before : t.delta
  const value = number(amount, Math.abs(amount) < 0.1 ? 3 : 2)
  return (
    (amount > 0 ? '+' : '') +
    value +
    (relative ? '%' : goal.kind === 'push' ? ' stages' : ' / 1K ticks')
  )
}
const opt = (value, title) => '<option value="' + value + '">' + title + '</option>'
const balance = (i, n) =>
  '<label>' +
  fragmentIcon(i) +
  (i ? currencies[i] : 'Gem budget') +
  '<input name="cash' +
  i +
  '" type="number" inputmode="decimal" min="0" max="9007199254740991" step="' +
  (i ? 'any' : '1') +
  '" placeholder="0" value="' +
  (n || '') +
  '"></label>'
const chip = (label, n) => '<div><small>' + label + '</small><strong>' + n + '</strong></div>'
const fmtStats = (stats) => stats.map((v, i) => keys[i] + ' ' + v).join(' / ')
const byProfile = 'iom-tools:plan:v5'
let remembered
const planKey = (p) => JSON.stringify([profileKey(p), p.fragments])
function last(profile) {
  try {
    const saved = remembered || JSON.parse(localStorage.getItem(byProfile))
    if (saved?.key === JSON.stringify(profile)) return saved
    if (saved?.key === planKey(profile)) {
      // Loadouts can change without resetting the player's balances or XP.
      if (saved.answer?.mode !== 'rotation' && saved.stats !== JSON.stringify(profile.stats))
        return { ...saved, answer: null }
      return saved
    }
  } catch {}
}
function remember(profile, request, answer, preferences) {
  remembered = {
    version: 6,
    key: planKey(profile),
    stats: JSON.stringify(profile.stats),
    request,
    answer,
    preferences,
  }
  try {
    localStorage.setItem(byProfile, JSON.stringify(remembered))
  } catch {}
}

function stepsHTML(r) {
  return r.steps
    .map((s, i) => {
      const t = s.item
      const text = t
        ? title(t)
        : s.oldLevel !== s.level
          ? 'Reach level ' + s.level
          : 'Speed Mod Pool depleted'
      const points = s.points.map((k) => '+1 ' + names[k]).join(' · ')
      const record = s.record > s.previous ? 'Projected record S' + s.record : ''
      const note = [points, record, t && !t.better ? 'Uncertain gain' : '']
        .filter(Boolean)
        .join(' · ')
      const meta = t
        ? cost(t) +
          ' · <b class="' +
          (t.better ? 'good' : '') +
          '">' +
          improvement(t, r.goal) +
          '</b>'
        : ''
      return (
        '<details class="step"><summary><span class="stepN">' +
        (i + 1 + (r.offset || 0)) +
        '</span><span class="stepMain"><strong>' +
        text +
        '</strong>' +
        (meta ? '<small>' + meta + '</small>' : '') +
        (note ? '<small class="good">' + note + '</small>' : '') +
        '</span><span class="stepTime">' +
        (s.ticks ? ticks(s.ticks) + ' ticks' : 'Now') +
        '</span></summary>' +
        '<div class="stepInfo"><p>' +
        (s.wait ? 'Farm ' + ticks(s.stepTicks) + ' ticks' : 'Ready from balance') +
        '</p>' +
        (t
          ? '<p>' +
            number(s.wallet[t.currency], 2) +
            ' ' +
            currencies[t.currency] +
            ' left · ' +
            planUnit(r.goal) +
            ' ' +
            number(t.before, 3) +
            ' to ' +
            number(t.before + t.delta, 3) +
            '</p>' +
            (!t.better ? '<p class="caution">Uncertain gain in the retest.</p>' : '')
          : '') +
        '<p>' +
        fmtStats(s.stats) +
        '</p><p>Speed Mod Pool ' +
        number(s.speed) +
        ' · XP ' +
        number(s.xp, 1) +
        '</p></div></details>'
      )
    })
    .join('')
}

function compareHTML(r) {
  if (!r.first.choices.length) return '<p class="sub">No unlocked upgrades left.</p>'
  return (
    '<p class="sub">Starting rates · Choose a first purchase to replan.</p>' +
    r.first.choices
      .map((t) => {
        const short = t.missing > 1e-8 ? 'Short ' + amount(t.missing) : 'Ready'
        const reachable = Number.isFinite(t.runs)
        return (
          '<div class="purchase"><div><strong>' +
          title(t) +
          '</strong><small>' +
          cost(t) +
          ' · ' +
          short +
          '</small>' +
          '<small>' +
          (reachable
            ? t.ticks
              ? ticks(t.ticks) + ' ticks'
              : 'Now'
            : t.currency
              ? 'No drops sampled'
              : 'Over budget') +
          '</small></div>' +
          '<div class="effect"><b class="' +
          (t.better ? 'good' : '') +
          '">' +
          improvement(t, r.goal) +
          '</b><small>' +
          (reachable ? (t.better ? 'Retested' : t.checked ? 'Uncertain' : 'Estimate') : '') +
          '</small></div>' +
          (reachable
            ? '<button type="button" class="pin" data-pin="' +
              t.id +
              '" aria-label="Plan ' +
              title(t) +
              ' first">First</button>'
            : '') +
          '</div>'
        )
      })
      .join('')
  )
}

function ratesHTML(r) {
  const a = r.first.rate
  return (
    '<div class="planSummary">' +
    chip('Ticks / dig', ticks(a.ticks)) +
    chip('XP / 1K ticks', number((1000 * a.xp) / a.ticks, 1)) +
    chip('Speed / dig', (a.speed > 0 ? '+' : '') + number(a.speed)) +
    '</div>' +
    '<table><thead><tr><th>Fragments</th><th>/ 1K ticks</th><th>End balance</th></tr></thead><tbody>' +
    a.loot
      .slice(1)
      .map(
        (v, i) =>
          '<tr><td>' +
          fragmentIcon(i + 1) +
          currencies[i + 1] +
          '</td><td>' +
          number((v * 1000) / a.ticks, 3) +
          '</td><td>' +
          number(r.wallet[i + 1], 2) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><p class="sub">Starting rates · ' +
    a.floors.length +
    ' simulations. End balances include all planned purchases.</p>'
  )
}

function asText(r) {
  return [
    'IOM Tools · ' + planUnit(r.goal) + ' · ' + ticks(r.ticks) + ' ticks',
    fmtStats(r.start),
    ...r.steps.map(
      (s, i) =>
        i +
        1 +
        '. ' +
        ticks(s.ticks) +
        ' ticks · ' +
        (s.item
          ? title(s.item) +
            ' · ' +
            price(s.item) +
            ' ' +
            currencies[s.item.currency] +
            ' · ' +
            improvement(s.item, r.goal)
          : s.level > s.oldLevel
            ? 'Level ' + s.level
            : 'Pool empty') +
        s.points.map((k) => ' · +1 ' + names[k]).join('') +
        (s.record > s.previous ? ' · S' + s.record : ''),
    ),
    r.reason,
  ]
    .filter(Boolean)
    .join('\n')
}

export function planner(
  root,
  p,
  { kind, goal, label, notify, modal, bars, blockLabel, preferences, searchFor },
) {
  const saved = last(p)
  const settings = saved?.request
  const baselines = loadBaselines(p, preferences.weights)
  const baselineStamp = () => JSON.stringify(baselines)
  const compatible =
    saved?.answer?.mode !== 'rotation' || JSON.stringify(saved.answer.opening) === baselineStamp()
  const $ = (id) => root.querySelector('#' + id)
  const buys = nextBuys(p)
  let worker = null,
    answer =
      saved?.version === 6 &&
      compatible &&
      JSON.stringify(saved?.preferences) === JSON.stringify(preferences)
        ? saved.answer
        : null,
    path = saved?.version === 6 ? settings.mode : 'rotation',
    focus = settings?.goal?.kind || kind
  const bank = settings?.wallet || [0, ...(p.fragments || Array(6).fill(0))]
  root.innerHTML =
    '<form class="panel" id="planForm"><h2>Plan progression</h2>' +
    '<fieldset id="planFields"><div class="tabs" id="pathMode"><button type="button" value="rotation">Farm + Push</button><button type="button" value="buys">Next buys</button><button type="button" value="levels">Level path</button></div>' +
    rotationFields +
    '<label id="singleGoal">Objective<select id="planGoal">' +
    Object.keys(label)
      .map((k) => opt(k, label[k]))
      .join('') +
    '</select></label>' +
    '<p class="sub" hidden id="planBalance"></p>' +
    '<label id="specific" hidden><span></span><select id="planTarget"></select></label>' +
    '<div class="planPair" id="spanPair"><label><span id="spanLabel"></span><select id="span"></select></label>' +
    '<label id="buildSource">Build<select id="source">' +
    opt(0, 'Current') +
    opt(1, 'Quick search') +
    '</select></label></div>' +
    '<details id="balances"><summary>Balances &amp; XP <small id="balCount"></small></summary>' +
    '<div class="inputs planWallet">' +
    [1, 2, 3, 4, 5, ...(p.asc ? [6] : []), 0].map((i) => balance(i, bank[i])).join('') +
    '<label>XP this level<input id="earned" type="number" step="any" min="0" inputmode="decimal" placeholder="0" value="' +
    (settings?.xp || '') +
    '"></label></div>' +
    '<p class="sub">Empty fields count as zero. Enter a gem budget to include gem upgrades.</p></details>' +
    '<div id="pinNote" hidden><span></span><button type="button">Clear</button></div></fieldset>' +
    '<button class="primary full" id="planRun" type="submit"></button>' +
    '<p class="planNote">Forecast only · My Game stays unchanged</p></form>' +
    '<section class="panel" id="pathOut"></section>'
  const f = $('planForm'),
    out = $('pathOut'),
    btn = $('planRun')
  const money = (i) => Number(f.elements['cash' + i]?.value || 0)
  const wallet = () => currencies.map((_, i) => money(i))
  let pin = path === 'rotation' ? 0 : settings?.pin || 0
  const confidence = () => ({ farm: +$('farmConfidence').value, push: +$('pushConfidence').value })
  function updateBaselines() {
    $('baseRows').innerHTML = baselineHTML(baselines, confidence())
    for (const b of $('baseRows').querySelectorAll('[data-search]'))
      b.onclick = () => searchFor(b.dataset.search)
  }
  function showPin() {
    const t = buys.find((t) => t.id === pin)
    $('pinNote').hidden = !t || path === 'rotation'
    $('pinNote').querySelector('span').textContent = t ? 'First · ' + title(t) : ''
  }
  function setPath() {
    for (const b of $('pathMode').children) b.setAttribute('aria-pressed', b.value === path)
    const dual = path === 'rotation'
    $('dual').hidden = !dual
    $('singleGoal').hidden = $('buildSource').hidden = dual
    $('spanPair').classList.toggle('single', dual)
    const count = +$('span').value || settings?.count || 3
    const options = dual ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 10]
    $('span').innerHTML = options
      .map((n) => opt(n, dual ? n + ' · to level ' + (p.level + n) : n))
      .join('')
    $('span').value = Math.min(dual ? 5 : 10, count)
    $('spanLabel').textContent = path === 'buys' ? 'Purchases' : 'Levels ahead'
    targets(+$('planTarget').value || goal[focus])
    updateBaselines()
    showPin()
  }
  function targets(index) {
    $('planBalance').hidden = path === 'rotation' || focus !== 'blend'
    $('planBalance').textContent = (preferences.xpShare ?? 50)+'% XP · '+(100-(preferences.xpShare ?? 50))+'% fragments per 1k ticks. Adjust priorities in Archaeology → XP + fragments.'
    const isBlock = focus === 'block'
    $('specific').hidden = path === 'rotation' || (!isBlock && focus !== 'frag')
    $('specific').querySelector('span').textContent = isBlock ? 'Block' : 'Fragment'
    if ($('specific').hidden) return
    const options = (isBlock ? blockIDs : ores)
      .map((_, i) => i)
      .filter((i) => (isBlock ? (p.asc === 2 || i < 21) && (p.asc || i % 7 !== 6) : p.asc || i < 6))
    $('planTarget').innerHTML = options
      .map((i) => opt(i, isBlock ? blockLabel(i) : i ? ores[i] : 'Efficiency'))
      .join('')
    $('planTarget').value = options.includes(index) ? index : options[0]
  }
  f.addEventListener(
    'invalid',
    () => {
      $('balances').open = true
    },
    true,
  )
  function ready() {
    worker?.terminate()
    worker = null
    $('planFields').disabled = false
    btn.classList.remove('stop')
    btn.innerHTML = icon('play') + 'Build plan'
  }
  function before() {
    if (path === 'rotation') {
      const need = ['farm', 'push'].filter((role) => !baselines[role])
      const n = +$('span').value
      let xp = -Number($('earned').value)
      for (let i = 0; i < n; i++) xp += levelXP(p.level + i)
      const count = buys.filter((t) => money(t.currency) >= t.cost).length
      out.innerHTML =
        '<div class="head"><h2>Level ' +
        p.level +
        ' → ' +
        (p.level + n) +
        '</h2><span class="sub">S' +
        p.record +
        ' record</span></div>' +
        '<div class="planSummary">' +
        chip('Baselines', 2 - need.length + ' / 2') +
        chip('Ready to buy', count) +
        chip('Level points', '+' + n) +
        '</div>' +
        '<div class="routePreview">' +
        '<div>' +
        symbol('frag') +
        '<strong>Farm</strong><span>Fund upgrades</span></div>' +
        '<div>' +
        symbol('push') +
        '<strong>Push</strong><span>Raise the record</span></div>' +
        '<div>' +
        symbol('xp') +
        '<strong>Level up</strong><span>Allocate points</span></div></div>' +
        '<p class="sub">' +
        (need.length
          ? 'Build plan runs a quick search for ' +
            (need.length === 2 ? 'both builds' : 'the missing build') +
            '.'
          : 'Both optimizer builds are ready.') +
        '</p>' +
        '<p class="sub">XP remaining · ' +
        number(Math.max(0, Math.ceil(xp))) +
        '</p>'
      return
    }
    const preview = buys.filter((t) => t.currency || money(0) > 0)
    const affordable = preview.filter((t) => money(t.currency) >= t.cost)
    const list = [...affordable, ...preview.filter((t) => !affordable.includes(t))]
    out.innerHTML =
      '<div class="head"><h2>Next upgrades</h2><span class="sub">' +
      preview.length +
      ' available</span></div>' +
      '<div class="planSummary">' +
      chip('Ready now', affordable.length) +
      chip(
        'To level ' + (p.level + 1),
        number(Math.max(0, Math.ceil(levelXP(p.level) - Number($('earned').value)))) + ' XP',
      ) +
      chip('Speed Mod Pool ' + helpButton('speed'), number(p.speed)) +
      '</div>' +
      (preview.length
        ? list
            .slice(0, 6)
            .map(
              (t) =>
                '<div class="purchase"><div><strong>' +
                title(t) +
                '</strong><small>' +
                cost(t) +
                '</small></div>' +
                '<small class="effect ' +
                (money(t.currency) >= t.cost ? 'good' : '') +
                '">' +
                (money(t.currency) >= t.cost
                  ? 'Ready'
                  : 'Short ' + amount(t.cost - money(t.currency))) +
                '</small></div>',
            )
            .join('')
        : '<p class="sub">No fragment upgrades left. Plan your next levels or enter a gem budget.</p>') +
      (list.length > 6
        ? '<p class="sub">Showing 6 of ' + list.length + ' · Build a plan to compare all.</p>'
        : '') +
      (list.length <= 6 ? '<p class="sub">Build a plan to compare gains and ticks.</p>' : '')
  }
  function summary() {
    $('balCount').textContent = wallet().some(Boolean) || +$('earned').value ? 'Entered' : 'Empty'
  }
  function reset() {
    answer = null
    summary()
    before()
    remember(p, requestForForm(), null, preferences)
  }
  function result(tab = 'Route') {
    const r = answer
    const header =
      '<div class="head"><h2>' +
      (r.mode === 'rotation' ? 'Farm + Push' : 'Upgrade path') +
      '</h2><button type="button" id="planCopy" class="quiet">' +
      icon('copy') +
      'Copy</button></div>'
    if (r.mode === 'rotation') {
      out.innerHTML = header + rotationHTML(r, tab)
      wireResult(r)
      return
    }
    const timeline = stepsHTML(r)
    const wins = r.first.rate.floors.filter((f) => f > p.record).length
    const sample = r.first.rate.floors.length
    const nextLevel = Number.isFinite(r.first.levelRuns)
      ? ticks(r.first.levelRuns * r.first.rate.ticks) + ' ticks'
      : '—'
    const odds =
      '<div class="chances"><span>At current rates · Level ' +
      (p.level + 1) +
      ' in <b>' +
      nextLevel +
      '</b></span><span>Beat S' +
      p.record +
      ' <b>' +
      wins +
      ' / ' +
      sample +
      ' sims</b></span></div>'
    out.innerHTML =
      header +
      '<div class="planSummary">' +
      chip('Ticks', ticks(r.ticks)) +
      chip('Purchases', r.buys) +
      chip('End level', r.level) +
      '</div>' +
      '<div id="routeTabs" class="tabs">' +
      ['Route', 'Compare', 'Income']
        .map(
          (name) =>
            '<button type="button" aria-pressed="' + (name === tab) + '">' + name + '</button>',
        )
        .join('') +
      '</div>' +
      (tab === 'Route'
        ? '<details class="openingBuild"><summary>Starting build · ' +
          number(r.first.base, 2) +
          ' ' +
          planUnit(r.goal) +
          '</summary>' +
          bars(r.start, true) +
          '</details>' +
          odds +
          '<div class="planSteps">' +
          timeline +
          '</div>' +
          (r.reason ? '<p class="sub caution">' + r.reason + '</p>' : '') +
          (timeline ? '<p class="sub">Cumulative ticks · Expand a step for details.</p>' : '') +
          (path === 'buys' && r.reason && r.level < 999
            ? '<button type="button" class="outlined" id="oneLevel">Plan the next level</button>'
            : '')
        : tab === 'Compare'
          ? compareHTML(r)
          : ratesHTML(r)) +
      '<details class="planHelp"><summary>How estimates work</summary><p>One build earns all currencies together. Upgrades are ranked by estimated gain per wait, with extra trials for leading choices. Only gains that pass a fresh comparison are selected automatically. Level paths use your chosen objective.</p><p>One tick is one timed attack. Auto-taps and Quake add no ticks. Estimates use averages for full digs. The level ETA uses starting rates. Prices from 1,000 display rounded up. XP follows an estimated level curve. The record advances only after enough projected runs for a conservative 90% chance. Cards, idols and ascension stay fixed.</p><p>Quick search tests a new starting build. New points are tested one at a time. Seed ' +
      r.seed +
      '.</p></details>'
    if ($('oneLevel'))
      $('oneLevel').onclick = () => {
        path = 'levels'
        $('span').value = '1'
        setPath()
        pin = 0
        showPin()
        reset()
        f.requestSubmit()
      }
    wireResult(r)
  }
  function wireResult(r) {
    $('routeTabs').onclick = (e) => {
      if (e.target.tagName === 'BUTTON') result(e.target.textContent)
    }
    for (const b of out.querySelectorAll('[data-pin]'))
      b.onclick = () => {
        pin = +b.dataset.pin
        showPin()
        reset()
        f.requestSubmit()
      }
    $('planCopy').onclick = async () => {
      const text = r.mode === 'rotation' ? rotationText(r) : asText(r)
      try {
        await navigator.clipboard.writeText(text)
        notify('Plan copied')
      } catch {
        modal('Copy plan', '<textarea readonly></textarea>')
        document.querySelector('#sheet textarea').value = text
      }
    }
  }
  for (const k of ['farm', 'push']) $(k + 'Confidence').value = settings?.confidence?.[k] || 85
  $('source').value = settings?.search ? '1' : '0'
  $('planGoal').value = focus
  targets(settings?.goal?.index ?? goal[focus])
  setPath()
  summary()
  showPin()
  ready()
  if (answer) result()
  else before()
  $('pathMode').onclick = (e) => {
    if (!e.target.value) return
    path = e.target.value
    if (path === 'rotation') pin = 0
    if (path === 'levels' && focus !== 'xp') {
      focus = 'xp'
      $('planGoal').value = focus
      targets()
    }
    setPath()
    reset()
  }
  $('pinNote').querySelector('button').onclick = () => {
    pin = 0
    showPin()
    reset()
  }
  f.oninput = (e) => {
    if (e.target.id.endsWith('Confidence')) updateBaselines()
    if (e.target === $('planGoal')) {
      focus = e.target.value
      targets(goal[focus])
    }
    reset()
  }
  function requestForForm() {
    return {
      mode: path,
      goal: target(focus, +$('planTarget').value, { ...preferences, basis: 'ticks' }),
      count: +$('span').value,
      wallet: wallet(),
      xp: +$('earned').value,
      pin,
      search: $('source').value === '1',
      confidence: confidence(),
    }
  }
  f.onsubmit = (e) => {
    e.preventDefault()
    if (worker) {
      ready()
      if (answer) result()
      else before()
      return
    }
    const request = requestForForm()
    const planGoal = request.goal
    const dual = path === 'rotation'
    if (request.xp >= levelXP(p.level)) {
      $('balances').open = true
      notify('XP this level must be below ' + number(Math.ceil(levelXP(p.level))) + '.')
      $('earned').focus()
      return
    }
    const fail = (msg) => {
      ready()
      before()
      notify(msg)
    }
    try {
      const current = (worker = new Worker(new URL('./worker.js', import.meta.url), {
        type: 'module',
      }))
      $('planFields').disabled = true
      btn.textContent = 'Stop planning'
      btn.classList.add('stop')
      out.innerHTML =
        '<h2>Building your path</h2><div class="planLive">' +
        symbol(dual ? 'frag' : focus) +
        '<div><strong role="status" id="phase">Simulating digs</strong><small id="pathCount"></small></div></div><progress aria-label="Plan progress" id="planProgress" max="' +
        request.count +
        '"></progress><div class="planSteps" id="latest"></div>'
      if (window.innerWidth < 780) btn.scrollIntoView({ block: 'start' })
      current.onmessage = ({ data }) => {
        if (worker !== current) return
        if (data.error) return fail(data.error)
        if (data.progress) {
          const { label, done, count, steps, baseline } = data.progress
          if (baseline) {
            baselines[baseline.role] = baseline
            saveBaseline(p, baseline)
            updateBaselines()
          }
          $('phase').textContent = label
          $('pathCount').textContent =
            done +
            ' / ' +
            count +
            (path === 'buys' ? ' purchases' : ' levels') +
            ' · ' +
            (steps || 0) +
            (steps === 1 ? ' step' : ' steps')
          if (done) $('planProgress').value = done
          if (steps)
            $('latest').innerHTML = dual
              ? routeSteps(data.progress.recent)
              : stepsHTML({
                  goal: planGoal,
                  steps: data.progress.recent,
                  offset: steps - data.progress.recent.length,
                })
          return
        }
        answer = data.result
        remember(p, request, answer, preferences)
        ready()
        result()
      }
      current.onerror = () => {
        if (worker === current) fail('Planner unavailable. Reload and try again.')
      }
      current.postMessage({
        task: 'plan',
        profile: p,
        ...(dual ? { baselines, weights: preferences.weights } : {}),
        ...request,
      })
    } catch (error) {
      fail(error.message)
    }
  }
  return () => {
    worker?.terminate()
    worker = null
    root.replaceChildren()
  }
}
