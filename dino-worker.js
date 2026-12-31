import { dinoSearch } from './dino.js'
self.onmessage = ({ data }) => {
  try {
    const result = dinoSearch(data, (status) => self.postMessage({ status }))
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
