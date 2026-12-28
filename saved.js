import { demo, validate } from './profile.js'
export const key = 'iom-tools:archaeology:v1'
export async function loadProfile(warn) {
  try {
    const data = localStorage.getItem(key)
    if (data) return { profile: validate(JSON.parse(data)), key, saved: true }
  } catch {
    warn('Could not read your saved build. Export changes before closing.')
  }
  return { profile: demo(), key, saved: false }
}
