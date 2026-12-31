import { chances } from './stage-odds.js'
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

const pct = (hits, n) => {
  const v = (100 * hits) / n
  if (hits && v < 0.01) return '&lt;0.01%'
  if (hits !== n && v > 99.99) return '&gt;99.99%'
  return number(v, 2) + '%'
}
const formatTicks = (v) =>
  v === 0 ? 'Start' : v < 1000 ? number(v) : number(Math.ceil(v / 10) / 100, 2) + 'K'

export function oddsTable(info, record) {
  const sparse = info.rows.some((r) => r.hits > 0 && r.hits < 5)
  return `<div class="tick-estimate">
    <h3>Ticks to reach a stage</h3>
    <table aria-label="Estimated ticks for a chance of reaching each stage at least once">
      <thead><tr><th scope="col">Stage</th><th scope="col">Per dig</th>${chances.map((q) => '<th scope="col">' + q * 100 + '%</th>').join('')}</tr></thead>
      <tbody>${info.rows
        .map(
          ({ stage, hits, ticks }) => `<tr ${stage === record + 1 ? 'class="next-stage"' : ''}>
        <th scope="row">S${stage}</th><td>${hits ? pct(hits, info.n) : '0 hits'}</td>
        ${
          ticks
            ? ticks
                .map((t) => '<td title="' + number(t) + ' ticks">' + formatTicks(t) + '</td>')
                .join('')
            : '<td class="rare-stage" colspan="3">' +
              (hits ? 'Only ' + hits + (hits === 1 ? ' hit' : ' hits') : 'Not reached in sample') +
              '</td>'
        }
      </tr>`,
        )
        .join('')}</tbody>
    </table>
    ${sparse ? '<small class="odds-note">Tick estimates need at least 5 hits.</small>' : ''}
    <details><summary>How to read the odds</summary>
      <p>Most likely is the stage where the most digs ended.${info.modes.length > 1 ? ' Tied finishes at ' + info.modes.map((s) => 'S' + s).join(', ') + '.' : ''} Top 10% is the highest stage reached or passed in at least one in ten digs. The peak is the highest result in ${number(info.n)} digs.</p>
      <p>Per dig shows the chance of reaching that stage or higher. The other columns estimate ticks for at least one hit, starting fresh. A dig restarts only when stamina runs out. A 90% chance still leaves a 10% chance of missing.</p>
      <p>Each failed dig costs all its ticks. A success counts only up to stage entry. Estimates assume the same build and starting Speed Mod Pool each dig. Long waits are rounded up. Rare results are less certain.</p>
    </details>
  </div>`
}

export function stageReport(record, build) {
  const info = build.stageOdds
  const mode = info.modes[0]
  const peakNote = record > info.peak
    ? `Your record is ${record-info.peak} ${record-info.peak===1?'stage':'stages'} above this sample. S${info.peak} was the highest of ${number(info.n)} digs. Rare runs can go farther. We need more hits to estimate your odds.`
    : `The peak is the best of ${number(info.n)} simulated digs. A longer run may reach higher stages.`
  return (
    `<div class="stage-compare push-compare">
    ${tile('Most likely', 'S' + mode + (info.modes.length > 1 ? ' (tie)' : ''), pct(info.modeCount, info.n) + ' finish')}
    ${tile('Top 10%', 'S' + info.top, pct(info.topHits, info.n) + ' reached')}
    ${tile('Sample peak', 'S' + info.peak, number(info.peakHits) + ' of ' + number(info.n))}
    <div class="personal-record"><span>Your record <b>S${record}</b></span><span>${build.wins ? '<b>' + pct(build.wins, info.n) + '</b> to beat it per dig' : 'No breaks in this sample'}</span></div>
  </div><p class="sub">${peakNote}</p>` + oddsTable(info, record)
  )
}

export function recordComparison(record, build) {
  const gap = build.peak - record
  return (
    '<div class="stage-compare">' +
    tile('Highest stage', number(record), 'Your record') +
    tile('Sample peak', number(build.peak), gap ? signed(gap) + ' vs record' : 'Tied record') +
    tile('Beat record', build.wins ? pct(build.wins, build.n) : 'No hits', number(build.wins) + ' of ' + number(build.n) + ' digs') +
    '</div>'
  )
}

export function projections(root, p, r, settings, displayed = r.pick) {
  const a = r.current,
    b = r.pick
  const combat = player(p, displayed.stats)
  const efficiency = (row) => row.loot.slice(1).reduce((v, x, i) => v + x * settings.weights[i], 0)
  const goal = r.goal
  const fixed = [
    ['XP', (row) => row.xpPerRun, symbol('xp'), goal.kind === 'xp' || goal.kind === 'blend'],
    ...ores
      .slice(1)
      .map((name, i) => [
        name,
        (row) => row.loot[i + 1],
        fragmentIcon(i + 1),
        goal.kind === 'frag' && goal.index === i + 1,
      ]),
    ['All fragments', (row) => row.loot.reduce((x, y) => x + y, 0), '', false],
    ['Efficiency', efficiency, '', (goal.kind === 'frag' && !goal.index) || goal.kind === 'blend'],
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
    tile(
      'Avg. stage',
      number(displayed.avg, 2),
      'Sample S' + displayed.min + '–S' + displayed.peak,
    ) +
    tile('Your record', p.record, 'Highest stage') +
    tile('Ticks / dig', number(displayed.ticks), number(displayed.minutes, 2) + ' min') +
    tile('Blocks / dig', number(displayed.broken), 'Speed ' + signed(displayed.speed)) +
    '</div><div class="head yieldHead"><h3>Projected yield</h3><select aria-label="Show yields per"><option value="ticks">Per 1k ticks</option><option value="minutes">Per minute</option><option value="dig">Per dig</option></select></div>' +
    '<table class="payout"><thead><tr><th>Reward</th><th>Current</th><th>' +
    (r.goal.kind === 'push' ? 'Candidate' : 'Build') +
    '</th><th>Change</th></tr></thead><tbody></tbody></table>' +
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
