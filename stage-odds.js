// Stage odds are computed only on the last, independent verification pass.

export const chances = [0.5, 0.8, 0.9]

export function stageSummary(histogram) {
  // Counts are exact finishing stages, sorted from highest to lowest.
  const n = histogram.reduce((total, [, count]) => total + count, 0)
  const modeCount = Math.max(...histogram.map(([, count]) => count))
  const modes = histogram
    .filter(([, count]) => count === modeCount)
    .map(([s]) => s)
    .reverse()
  let topHits = 0
  for (const [stage, count] of histogram) {
    topHits += count
    // A discrete stage may cover more than 10% of all digs.
    if (topHits * 10 >= n)
      return {
        n,
        modes,
        modeCount,
        top: stage,
        topHits,
        peak: histogram[0][0],
        peakHits: histogram[0][1],
      }
  }
}

// A temporary column per stage holds the tick on which each dig entered it.
// Nothing is written for a miss. The ending stage disambiguates zero ticks.
export function stageRecorder(n) {
  const entries = [],
    lengths = new Uint32Array(n)
  let index = 0
  return {
    enter(stage, ticks) {
      entries[stage] ??= new Uint32Array(n)
      entries[stage][index] = ticks
    },
    finish(ticks) {
      lengths[index++] = ticks
    },
    forecast(ends, record) {
      if (index !== n || ends.length !== n) throw Error('Incomplete verification digs.')
      const counts = new Map()
      for (const stage of ends) counts.set(stage, (counts.get(stage) || 0) + 1)
      const histogram = [...counts].sort((a, b) => b[0] - a[0])
      const info = stageSummary(histogram)
      const targets = new Set([info.modes[0], info.top, info.peak, record + 1])
      if (record >= info.modes[0] && record < info.peak) targets.add(record)
      const rows = [...targets]
        .sort((a, b) => a - b)
        .map((stage) => {
          const hits = histogram.reduce((sum, [s, count]) => sum + (s >= stage ? count : 0), 0)
          return { stage, hits, ticks: null }
        })
      let previous = [0, 0, 0]
      for (const row of rows) {
        if (row.hits < 5) continue
        const arrivals = [],
          failures = []
        for (let i = 0; i < n; i++) {
          if (ends[i] >= row.stage) arrivals.push(entries[row.stage][i])
          else failures.push(lengths[i])
        }
        const result = firstPassage(arrivals, failures)
        // Preserve nesting when adjacent targets use different time grids.
        row.ticks = result.ticks.map((t, i) => Math.max(previous[i], t))
        row.resolution = result.resolution
        previous = row.ticks
      }
      return { ...info, rows }
    },
  }
}

// Renewal equation for the time to first reach a stage, starting a fresh dig.
// By tick t we either hit in the first dig, or failed after d ticks and
// reached the stage in the remaining t-d ticks. Each observed dig has weight
// 1/n. This keeps the dependence between outcome and duration intact.
export function firstPassage(arrivals, failures) {
  if (
    arrivals.some((t) => !Number.isSafeInteger(t) || t < 0) ||
    failures.some((t) => !Number.isSafeInteger(t) || t <= 0)
  )
    throw Error('Invalid dig duration.')
  if (!arrivals.length) return null
  const n = arrivals.length + failures.length
  const lastArrival = Math.max(...arrivals)
  const lastMiss = failures.length ? Math.max(...failures) : 0
  // A conservative horizon: even a path of the longest misses followed by
  // the latest entry fits. One extra attempt protects against roundoff.
  const attempts = failures.length
    ? 1 + Math.ceil(Math.log1p(-chances.at(-1)) / Math.log(failures.length / n))
    : 1
  let resolution = 1,
    bins,
    horizon
  // For very long tails group durations by rounding UP. This can only
  // increase a budget vs the full empirical calculation. No truncation.
  const bin = (t) => Math.ceil(t / resolution)
  while (true) {
    bins = new Map()
    for (const ticks of failures) {
      const d = bin(ticks)
      bins.set(d, (bins.get(d) || 0) + 1)
    }
    horizon = bin(lastArrival) + (attempts - 1) * bin(lastMiss)
    if (horizon <= 500000 && horizon * bins.size <= 25000000) break
    resolution *= 2
  }
  const delays = Uint32Array.from(bins.keys()),
    counts = Uint32Array.from(bins.values())
  const cdf = new Float64Array(horizon + 1)
  for (const t of arrivals) cdf[bin(t)]++
  const ticks = []
  let successes = 0
  for (let t = 0; t <= horizon; t++) {
    successes += cdf[t]
    let sum = successes
    for (let i = 0; i < delays.length; i++)
      if (delays[i] <= t) sum += counts[i] * cdf[t - delays[i]]
    cdf[t] = sum / n
    while (ticks.length < chances.length && cdf[t] + 1e-12 >= chances[ticks.length])
      ticks.push(t * resolution)
    if (ticks.length === chances.length) return { ticks, resolution }
  }
  throw Error('Incomplete stage forecast.')
}
