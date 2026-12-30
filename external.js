// Seeded ports of both MIT Python models. See NOTICE.txt and EXTERNAL.md.
// engine-061 is the frozen implementation of their shared Python combat loop.
// Every run starts a fresh dig with the caller's current Speed Mod pool.
// The onBreak timings allow partial-dig boundaries in a banked-time replay.
import { prepare } from './engine-061.js'

export const externalPins = {
  lobo: 'https://github.com/lobogrande/IoM-Arch-Optimizer-Web/tree/7de0f2d99b2e470486a6cfe92e27d50db8572b90',
  simen: 'https://github.com/SimenB/IoM-Arch-Optimizer-Web/tree/59702b1b79f1a485dc7f5d43e57a1bcb934d7160',
}

function adapter(withSimen) {
  return function prepareExternal(p, allocation = p.stats, averageRewards = false) {
    // Both pins use (3 + 0.03 × rank) × Dirt IV for Gleaming. Only this
    // coefficient consumes row 46. Translate it to the shared kernel's
    // 3 × (1 + 0.03 × input) without mutating or revalidating the save.
    const up = { ...p.up, 46: (p.up[46] || 0) / 3 }
    // SimenB checks raw level, with no separate reward claim flags.
    const obelisk = withSimen ? p.ext.obelisk : 0
    const ext = {
      ...p.ext,
      diggyUnlocked: 0,
      obelisk,
      ob38Claim: obelisk >= 38 ? 1 : 2,
      ob66Claim: obelisk >= 66 ? 1 : 2,
      founder: withSimen ? p.ext.founder : 0,
    }
    const state = { ...p, up, ext }
    const run = prepare(state, allocation, averageRewards, { legacyGleamXP: true })
    return (seed, onEnter, onBreak) => {
      state.speed = p.speed
      return run(seed, onEnter, onBreak)
    }
  }
}

export const prepareLobo = adapter(false)
export const prepareSimen = adapter(true)
