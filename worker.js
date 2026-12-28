import { optimize } from './search.js'
self.onmessage = ({ data }) => {
  try {
    const result = optimize(data, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
