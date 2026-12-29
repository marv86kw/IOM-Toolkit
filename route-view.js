import { stageSummary } from './stage-odds.js'
import { keys, names, upgrades, ores } from './tables.js'
import { symbol, fragmentIcon } from './icons.js'
import { confidenceLevels, interval } from './baselines.js'

const fmt = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d })
const amount = (v) => fmt(v, v < 1 ? 3 : v < 10 ? 2 : 1)
const balance = (v) => fmt(v, 2)
const currencies = ['Gems', ...ores.slice(1)]
const label = { push: 'Push', farm: 'Farm', buy: 'Buy' }
export const ticks = (n) =>
  !Number.isFinite(n) ? 'Unavailable' : n < 999.5 ? fmt(n) : fmt(n / 1000, n < 10000 ? 2 : 1) + 'K'
const range = (pair, pct = false) =>
  pair ? pair.map((v) => (pct ? fmt(100 * v, 1) + '%' : amount(v))).join('–') : 'Too few drops'
const split = (v) => v.map((n, i) => keys[i] + ' ' + n).join(' · ')
const ranks = (t) => upgrades[t.id][0] + ' · ' + t.rank
const cost = (t) =>
  fmt(t.cost >= 1000 ? Math.ceil(t.cost - 1e-8) : t.cost, 2) + ' ' + currencies[t.currency]
const confidence = (id, title) =>
  '<label>' +
  title +
  '<select id="' +
  id +
  '">' +
  Object.keys(confidenceLevels)
    .map(
      (v) => '<option value="' + v + '"' + (+v === 85 ? ' selected' : '') + '>' + v + '%</option>',
    )
    .join('') +
  '</select></label>'

export const rotationFields =
  '<section id="dual"><div id="baseRows"></div>' +
  '<div class="planPair">' +
  confidence('farmConfidence', 'Farm confidence') +
  confidence('pushConfidence', 'Push confidence') +
  '</div></section>'

export function baselineHTML(saved, confidence) {
  return ['farm', 'push']
    .map((k) => {
      const entry = saved[k],
        a = entry?.rate
      const title = k === 'farm' ? 'Fragment efficiency' : 'Stage push'
      const odds = k === 'push' && a ? stageSummary(a.floors) : null
      const status = a
        ? k === 'farm'
          ? amount(a.score) + ' pts / 1K ticks'
          : 'Likely S' +
            odds.modes[0] +
            (odds.modes.length > 1 ? ' (tie)' : '') +
            ' · Top 10% S' +
            odds.top
        : 'Quick search included'
      const source = entry
        ? { normal: 'Balanced', quick: 'Quick', deep: 'Deep' }[entry.mode] +
          ' · ' +
          fmt(a.n) +
          ' digs'
        : ''
      return (
        '<div class="baseline ' +
        k +
        '">' +
        symbol(k === 'farm' ? 'frag' : 'push') +
        '<div><b>' +
        title +
        '</b><small>' +
        status +
        '</small></div><button type="button" class="quiet" data-search="' +
        k +
        '">' +
        (a ? 'Rerun' : 'Optimize') +
        ' ↗</button>' +
        (a
          ? '<details><summary>' +
            source +
            '</summary><p>' +
            split(a.stats) +
            '</p><p>' +
            confidence[k] +
            '% CI · ' +
            (k === 'farm' ? 'points / 1K ticks' : 'mean stage') +
            ' ' +
            range(interval(a, confidence[k])) +
            (odds
              ? ' · Peak S' + odds.peak + ' (' + fmt(odds.peakHits) + ' of ' + fmt(a.n) + ')'
              : '') +
            '</p></details>'
          : '') +
        '</div>'
      )
    })
    .join('')
}
function points(s) {
  return ['farm', 'push']
    .map((k) =>
      s.points[k].length ? label[k] + ' +1 ' + s.points[k].map((i) => names[i]).join(' · +1 ') : '',
    )
    .filter(Boolean)
    .join(' / ')
}
function action(s) {
  if (s.item) return ranks(s.item)
  if (s.level !== s.oldLevel) return 'Reach level ' + s.level
  if (s.empty) return 'Speed Mod Pool depleted'
  return (s.role === 'farm' ? 'Farm to stage ' : 'Push to stage ') + s.record
}
function statsTable(s) {
  return (
    '<table class="splitTable"><thead><tr><th>Stat</th><th>Farm</th><th>Push</th></tr></thead><tbody>' +
    s.splits.farm
      .map(
        (n, i) =>
          '<tr><td>' + names[i] + '</td><td>' + n + '</td><td>' + s.splits.push[i] + '</td></tr>',
      )
      .join('') +
    '</tbody></table>'
  )
}
export function routeSteps(steps) {
  return steps
    .map((s) => {
      const details = [
        s.item ? fragmentIcon(s.item.currency) + cost(s.item) : '',
        points(s),
        s.record > s.previous && (s.item || s.empty || s.level !== s.oldLevel)
          ? 'Record S' + s.record
          : '',
      ].filter(Boolean)
      return (
        '<details class="step routeStep"><summary><span class="taskTag ' +
        s.role +
        '">' +
        label[s.role] +
        '</span>' +
        '<span class="stepMain"><strong>' +
        action(s) +
        '</strong>' +
        details.map((line) => '<small>' + line + '</small>').join('') +
        '</span>' +
        '<span class="stepTime">' +
        (s.wait ? ticks(s.stepTicks) + ' ticks' : 'Ready') +
        '</span></summary>' +
        '<div class="stepInfo">' +
        (s.wait ? '<b>' + label[s.role] + ' build</b><p>' + split(s.start) + '</p>' : '') +
        (s.band
          ? '<p>' +
            s.confidence +
            (s.role === 'push'
              ? '% projected peak range · S' + s.band.join('–S') + '. Your best dig can fall outside this range.'
              : '% CI · ' + range(s.band) + ' pts / 1K ticks') +
            '</p>'
          : '') +
        '<p>' +
        ticks(s.ticks) +
        ' ticks total · Level ' +
        s.level +
        ' · S' +
        s.record +
        '</p>' +
        '<p>XP +' +
        amount(s.gain) +
        ' · Speed Mod Pool ' +
        fmt(s.speed) +
        '</p>' +
        (s.item
          ? '<p>' +
            currencies[s.item.currency] +
            ' left · ' +
            amount(s.wallet[s.item.currency]) +
            '</p>'
          : '') +
        (points(s) ? statsTable(s) : '') +
        '</div></details>'
      )
    })
    .join('')
}
function builds(r) {
  return r.history
    .map(
      (h, i) =>
        '<details class="stageBuild" ' +
        (i === 0 ? 'open' : '') +
        '><summary>Level ' +
        h.level +
        ' · S' +
        h.record +
        ' · ' +
        ticks(h.ticks) +
        ' ticks</summary>' +
        statsTable(h) +
        '<div class="intervals"><p>Farm · ' +
        amount(h.score) +
        ' pts / 1K ticks</p><small>' +
        r.confidence.farm +
        '% CI · ' +
        range(h.farm) +
        '</small>' +
        '<p>Push · ' +
        fmt(h.avg, 1) +
        ' avg. · S' +
        h.peak +
        ' sampled peak</p><small>' +
        r.confidence.push +
        '% CI · Avg. stage ' +
        range(h.push) +
        '<br>Chance to beat S' +
        h.record +
        ' in one dig · ' +
        range(h.odds, true) +
        '</small></div></details>',
    )
    .join('')
}
function ledger(r) {
  const levels = r.level - r.history[0].level
  const purchased = r.steps.filter((s) => s.item?.id === 12).length
  const total = r.earned.reduce((s, x) => s + x, 0)
  return (
    '<div class="ledger"><p class="sub">+' +
    amount(total) +
    ' fragments · +' +
    amount(r.xpGained) +
    ' XP</p>' +
    '<p class="sub">Stat points +' +
    (levels + purchased) +
    ' · ' +
    levels +
    ' from levels · ' +
    purchased +
    ' purchased</p>' +
    '<table><thead><tr><th>Balance</th><th>Earned</th><th>Spent</th><th>Left</th></tr></thead><tbody>' +
    currencies
      .map(
        (name, i) =>
          '<tr><td>' +
          fragmentIcon(i) +
          name +
          '</td><td>' +
          balance(r.earned[i]) +
          '</td><td>' +
          balance(r.spent[i]) +
          '</td><td>' +
          balance(r.wallet[i]) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><p class="sub">' +
    amount(r.xp) +
    ' XP into level ' +
    r.level +
    ' · ' +
    fmt(r.speed) +
    ' Speed Mod Pool</p></div>'
  )
}
const chip = (name, v) => '<div><small>' + name + '</small><strong>' + v + '</strong></div>'
export function rotationHTML(r, tab) {
  const hasPush = r.steps.some((s) => s.role === 'push')
  const intro =
    hasPush || r.reason
      ? ''
      : '<p class="sub">Farm throughout. No separate push cleared the record threshold.</p>'
  return (
    '<div class="planSummary">' +
    chip('Total ticks', ticks(r.ticks)) +
    chip('End level', r.level) +
    chip('Record', 'S' + r.record) +
    '</div>' +
    '<div id="routeTabs" class="tabs">' +
    ['Route', 'Builds', 'Income']
      .map(
        (name) =>
          '<button type="button" aria-pressed="' + (tab === name) + '">' + name + '</button>',
      )
      .join('') +
    '</div>' +
    (tab === 'Builds' ? builds(r) : tab === 'Income' ? ledger(r) : intro + routeSteps(r.steps)) +
    (r.reason ? '<p class="sub caution">' + r.reason + '</p>' : '') +
    '<details class="planHelp"><summary>How this route works</summary>' +
    '<p>Ticks are attacks. Each row shows the extra ticks for that step. Banked seconds vary with speed and Flurry.</p>' +
    '<p>Each level compares farming, pushing first and upgrading first. The planner favors the highest stage supported at your confidence, then weighted fragments per tick. Each attempted dig earns XP and fragments. Points from levels and purchases go to both builds.</p>' +
    '<p>Push confidence sets the interval for mean stage and the Wilson interval for record odds. The lower odds must support that same chance across the planned attempts. At least five simulated digs must reach the target. Peak ranges estimate the best stage across the planned attempts.</p>' +
    '<p>Farm confidence sets the interval for weighted fragments per 1K ticks. Both settings affect purchase comparisons. Intervals estimate the current rates. They do not guarantee the entire route.</p>' +
    '<p>Purchases weigh verified gains against cost and time left across all selected levels. The route is recalculated at stage unlocks, purchases and level changes. XP costs and future balances are estimates. My Game stays unchanged.</p></details>'
  )
}
export function rotationText(r) {
  return [
    'IOM Tools · Farm + Push · ' + ticks(r.ticks) + ' ticks · Level ' + r.level + ' · S' + r.record,
    'Farm ' + r.confidence.farm + '% · Push ' + r.confidence.push + '%',
    ...r.steps.map((s, i) =>
      [
        i + 1 + '. ' + label[s.role] + ' · ' + (s.wait ? ticks(s.stepTicks) + ' ticks' : 'Ready'),
        action(s),
        s.item ? cost(s.item) : '',
        s.wait ? split(s.start) : '',
        points(s),
        s.record > s.previous ? 'S' + s.record : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    'End farm · ' + split(r.history.at(-1).splits.farm),
    'End push · ' + split(r.history.at(-1).splits.push),
    r.reason,
  ]
    .filter(Boolean)
    .join('\n')
}
