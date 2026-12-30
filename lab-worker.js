import { compare, eligible } from './lab-core.js'
self.onmessage = ({ data: { records, digs, trials } }) => {
  try {
    const { cases, skips } = eligible(records)
    const rows = cases.map((c, i) =>
      compare(c, { digs, trials, seed: 20000000 * (1 + (i % 180)) }, (model) =>
        postMessage({ i, model, total: cases.length }),
      ),
    )
    postMessage({ rows, skips, digs, trials })
  } catch (e) {
    postMessage({ failed: true })
  }
}
