import { solveImport } from './joint.js'
const cache = new Map()
self.onmessage = ({ data }) => {
  try {
    self.postMessage(solveImport(...data, cache))
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
