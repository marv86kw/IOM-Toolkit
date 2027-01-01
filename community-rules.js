// Shared by the feedback form and Worker. Public credit is a separate choice.
export const feedbackLimit = 800
export const feedbackKinds = ['bug', 'feedback', 'idea']
export const feedbackAreas = ['Archaeology', 'Dino', 'Planner', 'My Game', 'Test data', 'Thank you']

export function discordName(value) {
  if (typeof value !== 'string') throw Error('Enter your Discord username.')
  const name = value.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_.]{2,32}$/.test(name) || name.includes('..'))
    throw Error('Use your Discord username, 2–32 letters, numbers, underscores or periods.')
  return name
}

// An old approval can predate today's handle rules. Keep the public response
// to validated names and approved categories even when a legacy row is malformed.
export function publicNames(rows) {
  const seen = new Set()
  const names = []
  for (const row of rows) {
    const category = row?.category
    if (!['bugs', 'ideas', 'data'].includes(category)) continue
    let discord
    try {
      discord = discordName(row.discord)
    } catch {
      continue
    }
    const key = category + ':' + discord
    if (seen.has(key)) continue
    seen.add(key)
    names.push({ category, discord })
  }
  return names
}

export function publicCredit(value) {
  if (value === undefined) return null
  if (value?.publish !== true) throw Error('Public credit needs permission.')
  return { discord: discordName(value.discord), publish: true }
}

export function cleanFeedback(data) {
  if (!feedbackKinds.includes(data.kind) || !feedbackAreas.includes(data.area))
    throw Error('Choose a feedback category and page.')
  if (
    typeof data.message !== 'string' ||
    !data.message.trim() ||
    data.message.length > feedbackLimit ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(data.message)
  )
    throw Error('Enter a short message of up to ' + feedbackLimit + ' characters.')
  if (
    typeof data.id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.id)
  )
    throw Error('Reopen the feedback form.')
  const discord = data.discord === undefined ? null : discordName(data.discord)
  if (data.publish !== false && !(data.publish === true && discord))
    throw Error('Choose whether to receive public credit.')
  return {
    id: data.id,
    kind: data.kind,
    area: data.area,
    message: data.message.trim(),
    discord,
    publish: data.publish,
  }
}

// Ratings use a new random ID for each wizard, never a player or device ID.
export const toolkitVersion = 'v0.8.0'
export const ratingReasons = {
  stats: 'Stat readings',
  cards: 'Block cards',
  bonuses: 'Missing bonuses',
  upgrades: 'Upgrade levels',
  flow: 'Confusing steps',
}

export function cleanRating(data) {
  const { id, vote, reason, source, inferred, confirmed, pending } = data
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
    ![1, -1].includes(vote) ||
    !['full', 'partial', 'manual'].includes(source) ||
    !(
      reason === null ||
      (vote === -1 && typeof reason === 'string' && Object.hasOwn(ratingReasons, reason))
    ) ||
    ![inferred, confirmed, pending].every((n) => Number.isInteger(n) && n >= 0) ||
    inferred + confirmed + pending < 1 ||
    inferred + confirmed + pending > 51
  )
    throw Error('Invalid import rating.')
  return { id, vote, reason, source, inferred, confirmed, pending }
}
