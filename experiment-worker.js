import { runExperiment } from './experiment.js'
self.onmessage = ({ data }) => {
  try {
    const result = runExperiment(data.records, data.options, (progress) =>
      self.postMessage({ progress }),
    )
    self.postMessage({ result })
  } catch {
    self.postMessage({ failed: true })
  }
}
