import { plan } from './planner.js'
import { optimize } from './search.js'
self.onmessage = ({ data }) => {
  try {
    const run = data.task === 'plan' ? plan : optimize
    let last = -Infinity,
      stage
    const result = run(data, (progress) => {
      const now = performance.now()
      if (
        data.task === 'plan' ||
        progress.stage !== stage ||
        now - last >= 65 ||
        progress.done === progress.active.length
      ) {
        self.postMessage({ progress })
        last = now
        stage = progress.stage
      }
    })
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
