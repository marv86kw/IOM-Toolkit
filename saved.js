import { demo, validate, parseSave } from './profile.js'

const legacy = 'iom-tools:archaeology:v1'
function read(key) {
  const item = localStorage.getItem(key)
  if (item) return validate(JSON.parse(item))
}

// Optional deployment-only snapshot. The public build and Git repository ship
// without it. Keep the original device save in its own slot on first use.
export async function loadProfile(warn) {
  let seed,
    previous,
    activeKey = legacy
  if (location.hostname.endsWith('.chatgpt.site') || location.hostname === '127.0.0.1') {
    try {
      const response = await fetch('./owner-profile.json', {
        cache: 'no-store',
        signal: AbortSignal.timeout(4500),
      })
      const text = response.ok ? await response.text() : ''
      if (text.trimStart().startsWith('{')) {
        seed = parseSave(text)
        seed.source = 'My build'
      }
    } catch {
      warn('Could not load the starting build. Using this device.')
    }
  }
  try {
    const currentKey = localStorage.getItem(legacy + ':active')
    if (currentKey === legacy + ':personal' || seed) activeKey = legacy + ':personal'
    if (activeKey !== legacy) {
      try {
        previous = read(legacy)
      } catch {
        warn('Previous build could not be read.')
      }
    }
    const stored = read(activeKey)
    if (stored) return { profile: stored, key: activeKey, previous, seed, saved: true }
    if (seed) {
      localStorage.setItem(activeKey, JSON.stringify(seed))
      localStorage.setItem(legacy + ':active', activeKey)
      return { profile: seed, key: activeKey, previous, seed, saved: true }
    }
  } catch {
    warn('Device storage is unavailable. Export changes before closing.')
  }
  return { profile: seed || previous || demo(), key: activeKey, previous, seed, saved: false }
}
