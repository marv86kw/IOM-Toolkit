import { fragmentIcon, symbol } from './icons.js'
import { ores } from './tables.js'
import { player } from './player.js'
const number = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const amount = (n) =>
  n === 0
    ? '0'
    : Math.abs(n) < 0.0001
      ? '<0.0001'
      : number(n, Math.abs(n) < 1 ? 4 : Math.abs(n) < 10 ? 3 : 2)
const signed = (n) => (n > 0 ? '+' : '') + number(n, 1)
const tile = (label, value, small) =>
  '<div><small>' +
  label +
  '</small><strong>' +
  value +
  '</strong><small>' +
  small +
  '</small></div>'

export function recordComparison(record, build) {
  const gap = build.peak - record
  const beats = number(100 * build.wins / build.n, 2)
  return '<div class="stage-compare">' +
    tile('Highest stage', number(record), 'Your record') +
    tile('Simulated best', number(build.peak), gap ? signed(gap) + ' vs record' : 'Tied record') +
    tile('Beat record', beats + '%', number(build.wins) + ' of ' + number(build.n) + ' digs') +
    '</div>'
}

export function projections(root, p, r, settings) {
  const a = r.current,
    b = r.pick
  const combat = player(p, b.stats)
  const efficiency = (row) => row.loot.slice(1).reduce((v, x, i) => v + x * settings.weights[i], 0)
  const goal = r.goal
  const fixed = [
    ['XP', (row) => row.xpPerRun, symbol('xp'), goal.kind === 'xp'],
    ...ores
      .slice(1)
      .map((name, i) => [
        name,
        (row) => row.loot[i + 1],
        fragmentIcon(i + 1),
        goal.kind === 'frag' && goal.index === i + 1,
      ]),
    ['All fragments', (row) => row.loot.reduce((x, y) => x + y, 0), '', false],
    ['Efficiency', efficiency, '', goal.kind === 'frag' && !goal.index],
  ]
  if (goal.kind === 'block')
    fixed.unshift([
      ores[goal.index % 7] + ' T' + (1 + Math.floor(goal.index / 7)),
      (row) => row.score * (goal.basis === 'ticks' ? row.ticks / 1000 : row.minutes),
      symbol('block'),
      true,
    ])
  const metric = (name, v) => '<div><small>' + name + '</small><b>' + v + '</b></div>'
  root.innerHTML =
    '<h3>Build statistics</h3><div class="resultTiles">' +
    tile('Avg. stage', number(b.avg, 2), 'Min ' + b.min + ' · Max ' + b.peak) +
    tile('Your record', p.record, 'Highest stage') +
    tile('Ticks / dig', number(b.ticks), number(b.minutes, 2) + ' min') +
    tile('Blocks / dig', number(b.broken), 'Speed ' + signed(b.speed)) +
    '</div><div class="head yieldHead"><h3>Projected yield</h3><select aria-label="Show yields per"><option value="ticks">Per 1k ticks</option><option value="minutes">Per minute</option><option value="dig">Per dig</option></select></div>' +
    '<table class="payout"><thead><tr><th>Reward</th><th>Current</th><th>Build</th><th>Change</th></tr></thead><tbody></tbody></table>' +
    '<details><summary>Combat stats</summary><div class="combat">' +
    [
      ['Stamina', combat.stamina],
      ['Damage', combat.damage],
      ['Armor pen.', combat.armorPen],
      ['Critical', number(combat.crit * 100, 2) + '%'],
      ['XP gain', number(combat.xp, 2) + '×'],
      ['Fragment gain', number(combat.frag, 2) + '×'],
    ]
      .map((row) => metric(...row))
      .join('') +
    '</div></details>'
  const selector = root.querySelector('select')
  selector.value = settings.basis
  const totals = root.querySelector('tbody')
  function update() {
    const rate = (row) =>
      selector.value === 'ticks'
        ? 1000 / row.ticks
        : selector.value === 'minutes'
          ? 1 / row.minutes
          : 1
    totals.innerHTML = fixed
      .map(([name, get, graphic, highlight]) => {
        const from = get(a) * rate(a),
          to = get(b) * rate(b)
        const delta = from ? 100 * (to / from - 1) : 0
        const change = !from && to > 0 ? 'New' : Math.abs(delta) < 0.05 ? '–' : signed(delta) + '%'
        const tone = change === '–' ? 'sub' : to > from ? 'good' : 'bad'
        const label =
          name === 'Efficiency'
            ? ' title="Weighted fragment points using your advanced settings"'
            : ''
        return (
          '<tr class="' +
          (highlight ? 'metricPrimary' : '') +
          '"><td' +
          label +
          '>' +
          graphic +
          name +
          '</td><td>' +
          amount(from) +
          '</td><td><strong>' +
          amount(to) +
          '</strong></td><td class="' +
          tone +
          '">' +
          change +
          '</td></tr>'
        )
      })
      .join('')
  }
  selector.onchange = update
  update()
}
