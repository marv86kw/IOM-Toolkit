// The repository keeps engineering details. Patch pages share only release IDs and dates.
import { readFileSync } from 'node:fs'
import { toolkitVersion } from './community-rules.js'

export function releases(markdown = readFileSync('CHANGELOG.md', 'utf8')) {
  const sections = markdown.replaceAll('\r', '').split(/^## /m).slice(1)
  const entries = sections.map((section) => {
    const [version, heading, ...lines] = section.trim().split('\n').filter(Boolean)
    const match = /^\*\*(.+)\*\* · (\d{1,2} [A-Z][a-z]{2} \d{4})$/.exec(heading)
    if (
      !/^(Launch|v\d+\.\d+\.\d+)$/.test(version) ||
      !match ||
      !lines.length ||
      lines.some((line) => !line.startsWith('- '))
    )
      throw Error('Check CHANGELOG.md near ' + version)
    const id = version.toLowerCase()
    const title = match[1]
    const items = lines.map((line) => line.slice(2))
    return { version, id, title, date: match[2], items }
  })
  if (
    entries[0]?.version !== 'Launch' ||
    entries.at(-1)?.version !== toolkitVersion ||
    new Set(entries.map((e) => e.id)).size !== entries.length
  )
    throw Error('Check first, latest and duplicate releases in CHANGELOG.md')

  return entries
}
