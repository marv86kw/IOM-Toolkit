import { runRanges } from './run-range.js'
import { evaluate, simulateRate } from './accuracy.js'
const replayCache = new Map()
self.onmessage = ({ data }) => {
  const { records, target, exact, version } = data
  let count = 0
  try {
    if (data.task === 'comparison') {
      const rates = data.rates ?? simulateRate(data.profile)
      let bands = null
      try {
        bands = runRanges(data.profile, data.bank)
      } catch {
        /* Keep the original forecast available. */
      }
      self.postMessage({ rates, bands })
      return
    }
    if (data.task === 'rates') {
      self.postMessage({ rates: simulateRate(data.profile) })
      return
    }
    const report = evaluate(
      records,
      target,
      exact,
      version,
      () => {
        if (++count % 5 === 0) self.postMessage({ count })
      },
      data.source,
      replayCache,
    )
    self.postMessage({ report })
  } catch {
    self.postMessage({ failed: true })
  }
}
