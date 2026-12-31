import { demo, validate } from './profile.js'

export const key = 'iom-tools:archaeology:v1'
const recoveryKey = key + ':previous'

function decode(raw) {
  if (!raw) return null
  try {
    const profile = validate(JSON.parse(raw))
    // A few earlier builds predate the list of imported bonuses.
    if (!Array.isArray(profile.from)) profile.from = []
    if (typeof profile.source !== 'string') profile.source = 'Manual'
    return profile
  } catch {
    return null
  }
}

export async function loadProfile(warn) {
  let revision = null
  try {
    revision = localStorage.getItem(key)
    const profile = decode(revision)
    if (profile) return { profile, key, revision, saved: true }
    const previous = localStorage.getItem(recoveryKey)
    const fallback = decode(previous)
    if (fallback) {
      const message = 'Recovered an earlier save. Check My Game and save again.'
      warn(message)
      return { profile: fallback, key, revision, saved: true, message }
    }
    if (!revision && !previous) return { profile: demo(), key, revision, saved: false }
  } catch {
    const message = 'Browser storage unavailable. Export JSON before closing.'
    warn(message)
    return { profile: demo(), key, revision, saved: false, message }
  }
  const message = 'Could not read your saved game. Restore a backup using Import my stats.'
  warn(message)
  return { profile: demo(), key, revision, saved: false, message }
}

// Keep the original storage format for existing players and Test data.
// Compare the raw save, since validating older builds can fill new defaults.
export function saveProfile(profile, revision) {
  const raw = JSON.stringify(validate(profile))
  let current
  try {
    current = localStorage.getItem(key)
  } catch {
    throw Error('Browser storage unavailable. Export JSON before closing.')
  }
  if (current !== revision)
    throw Error('My Game changed in another tab. Export this draft, then reload before saving.')
  try {
    localStorage.setItem(key, raw)
    if (localStorage.getItem(key) !== raw) throw Error()
  } catch {
    throw Error('Could not save in this browser. Export JSON before closing.')
  }
  // Recovery is best effort. An invalid old value must never displace a good copy.
  try {
    if (current !== raw) localStorage.setItem(recoveryKey, decode(current) ? current : raw)
  } catch {}
  return raw
}
