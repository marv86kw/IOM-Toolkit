import { plan } from './planner.js'
import { optimize } from './search.js'
self.onmessage = ({ data }) => {
  try {
    const run = data.task === 'plan' ? plan : optimize
    const result = run(data, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
