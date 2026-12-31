import { ores } from './tables.js'

// Six fragment drops, indexed Common through Divine. Dirt only awards XP.
export const presets = {
  Balanced: [1, 1.5, 2.5, 5, 7, 12],
  Quantity: [1, 1, 1, 1, 1, 1],
  'Rare focus': [1, 2, 4, 8, 16, 32],
}
export const defaults = { basis: 'ticks', weights: presets.Balanced, xpShare: 50 }

export function checkWeights(weights, asc = 2) {
  if (
    !Array.isArray(weights) ||
    weights.length !== 6 ||
    Array.from(weights).some((x) => !Number.isFinite(x) || x < 0 || x > 1000)
  )
    throw Error('Enter six weights between 0 and 1,000.')
  if (!weights.slice(0, asc ? 6 : 5).some(Boolean))
    throw Error('Give at least one unlocked fragment a positive weight.')
}

export function target(kind, index, settings) {
  const result = { kind }
  if (kind !== 'push') result.basis = settings.basis
  if (kind === 'frag' || kind === 'block') result.index = index
  if (kind === 'frag' && index === 0) result.weights = settings.weights.slice()
  if (kind === 'blend') {
    result.weights = settings.weights.slice()
    result.xpShare = settings.xpShare ?? defaults.xpShare
  }
  return result
}
// A proportional improvement matters equally at equal priority, whatever
// the numerical scales of the two currencies. Apply this to pooled rates.
export function blendRate(xp, points, share) {
  if (share === 100) return xp
  if (share === 0) return points
  if (!xp || !points) return 0
  const a = share / 100
  return Math.exp(a * Math.log(xp) + (1 - a) * Math.log(points))
}

export function objective(goal, asc) {
  if (goal.basis !== undefined && !['minutes', 'ticks'].includes(goal.basis))
    throw Error('Unknown yield unit.')
  // For the blend, collect the two streams separately in measure().
  if (goal.kind === 'blend') {
    if (!Number.isInteger(goal.xpShare) || goal.xpShare < 0 || goal.xpShare > 100)
      throw Error('XP priority must be between 0 and 100%.')
    if (goal.xpShare === 100) return (r) => r.xp
  }
  if (goal.kind === 'blend' || (goal.kind === 'frag' && goal.index === 0)) {
    const weights = goal.weights ?? defaults.weights
    checkWeights(weights, asc)
    return (r) => weights.reduce((total, w, i) => total + w * r.frags[i + 1], 0)
  }
  if (goal.kind === 'push') return (r) => r.floor
  if (goal.kind === 'xp') return (r) => r.xp
  if (goal.kind === 'block') return (r) => r.counts[goal.index]
  return (r) => r.frags[goal.index]
}

export function unit(goal) {
  if (goal.kind === 'push') return 'Avg. stage'
  if (goal.kind === 'blend') return 'Blend score'
  const label =
    goal.kind === 'xp'
      ? 'XP'
      : goal.kind === 'block'
        ? ores[goal.index % 7] + ' T' + (1 + Math.floor(goal.index / 7))
        : goal.index
          ? ores[goal.index]
          : 'Points'
  return label + (goal.basis === 'ticks' ? ' / 1k ticks' : ' / min')
}
export const modes = {
  quick: [56, 4, 4, 36, 9, 5, 28, 120],
  normal: [136, 7, 6, 84, 16, 8, 64, 360],
  deep: [300, 12, 10, 160, 32, 12, 120, 900],
}
export function maxSimulations(mode, n) {
  const [start, , , nearby, , finalists] = modes[mode]
  const [a, b, c, d] = samples(mode, n)
  return start * a + nearby * b + (finalists + 1) * c + 3 * d
}
export const iterations = { quick: 250, normal: 1000, deep: 4000 }
export function samples(mode, n) {
  if (!Number.isInteger(n) || n < 100 || n > 20000) throw Error('Use 100–20,000 iterations.')
  // Each pass uses fresh seeds. A larger budget also improves the shortlist.
  const ratio = { quick: [60, 25, 8], normal: [65, 25, 6], deep: [120, 40, 7] }[mode]
  return [...ratio.map((d, i) => Math.max([4, 9, 28][i], Math.ceil(n / d))), n]
}
