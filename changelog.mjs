// One history for GitHub, the static page and the in-app version dialog.
// The file uses only release headings, dated titles and one-line bullets.
import { readFileSync } from 'node:fs'
import { toolkitVersion } from './community-rules.js'

function escape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function changelogPage(markdown = readFileSync('CHANGELOG.md', 'utf8')) {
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
    const title = escape(match[1])
    const items = lines.map((line) => '<li>' + escape(line.slice(2)) + '</li>').join('\n')
    return { version, id, title, date: match[2], items }
  })
  if (
    entries[0]?.version !== 'Launch' ||
    entries.at(-1)?.version !== toolkitVersion ||
    new Set(entries.map((e) => e.id)).size !== entries.length
  )
    throw Error('Check first, latest and duplicate releases in CHANGELOG.md')

  const links = entries.map(({ id, version }) => `<a href="#${id}">${version}</a>`).join('')
  const posts = entries
    .map(
      ({ version, id, title, date, items }) =>
        `<article id="${id}" aria-labelledby="title-${id}">
       <div class="edition"><a href="#${id}">${version}</a> <span>${date}</span>${version === toolkitVersion ? '<b id="latest">Latest</b>' : ''}</div>
       <h2 id="title-${id}">${title}</h2><ul>${items}</ul>
     </article>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#101118">
  <title>Changelog · IOM Tools</title>
  <link rel="stylesheet" href="./style.css">
  <link rel="stylesheet" href="./community.css">
</head>
<body>
  <main class="history" id="top">
    <div class="history-links"><a href="./#optimizer">← IOM Tools</a><a href="./?model">Model &amp; credits</a></div>
    <div class="history-title"><h1>Changelog</h1><a href="#latest">Latest · ${toolkitVersion} ↓</a></div>
    <div class="history-grid">
      <div class="history-index" role="navigation" aria-label="Jump to release">${links}</div>
      <div class="history-posts">${posts}</div>
    </div>
    <div class="history-links"><a href="#top">Back to top ↑</a><a href="https://github.com/marv86kw/IOM-Toolkit">Source on GitHub</a></div>
  </main>
</body>
</html>`
}
