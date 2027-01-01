// Player-facing static pages. No database access, raw HTML or runtime Markdown parser.
import { readFileSync, statSync, existsSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { releases } from './changelog.mjs'
import { toolkitVersion } from './community-rules.js'

const site = 'https://iom-tools.pages.dev'
const repo = 'https://github.com/marv86kw/IOM-Toolkit/blob/main/'
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
const idHref = (id) => '/patches/' + id + '/'
const versionLabel = (id) => (id === 'launch' ? 'Launch' : id)
const imagePattern = /^!\[([^\]]+)\]\((patch-[a-z0-9.-]+\.(?:webp|png|jpg|gif|mp4))\)$/
const check = (condition, message) => {
  if (!condition) throw new Error(message)
}

// Small, intentionally strict subset of Markdown, shared by the author preview and release build.
export function note(markdown, id) {
  const blocks = markdown
    .trim()
    .replaceAll('\r', '')
    .split(/\n\s*\n/)
    .map((s) => s.trim())
  const title = blocks.shift()?.match(/^# (.+)$/)?.[1]
  const bullets = blocks.shift()?.split('\n') || []
  const why = blocks.shift()?.match(/^> (.+)$/)?.[1]
  check(
    title &&
      why &&
      bullets.length >= 2 &&
      bullets.length <= 4 &&
      bullets.every((b) => /^- .+/.test(b)),
    'Check the headline, bullets and reason in ' + id,
  )
  const summary = bullets.map((b) => b.slice(2))
  check(
    ![title, ...summary, why].some((line) => line.includes('[')),
    'Replace template text in ' + id,
  )
  const media = []
  let section = false,
    detail = false,
    html = ''
  for (const block of blocks) {
    const lines = block.split('\n')
    if (block.startsWith('#')) {
      check(/^#{2,3} .+$/.test(block), 'Expected ## or ### in ' + id)
      if (detail) html += '</div></details>'
      detail = block.startsWith('### ')
      if (detail) {
        html += '<details><summary>' + inline(block.slice(4)) + '</summary><div class="deep">'
      } else {
        if (section) html += '</section>'
        section = true
        html += '<section><h2>' + inline(block.slice(3)) + '</h2>'
      }
    } else if (block.startsWith('!')) {
      check(lines.length <= 2, 'Use one image or one pair per group in ' + id)
      html +=
        '<div class="frames">' +
        lines
          .map((line) => {
            const [, caption, src] = line.match(imagePattern) || []
            check(
              src && !src.includes('..') && caption.trim(),
              'Invalid image path or caption in ' + id,
            )
            const [label, ...description] = caption.split(' | ')
            const asset = 'images/' + src.slice(6)
            media.push(asset)
            const url = '/patches/' + asset
            const photo = src.endsWith('.mp4')
              ? '<video controls muted playsinline preload="none" poster="' + url.replace(/\.mp4$/, '-before.webp') +
                '" aria-label="' + esc(caption) + '" src="' + url + '"></video>'
              : src.endsWith('.gif')
              ? '<a href="' + url + '" target="_blank" rel="noopener">Open recording ↗</a>'
              : '<a class="enlarge" href="' +
                url +
                '" aria-label="Enlarge ' +
                esc(caption) +
                '"><img loading="lazy" src="' +
                url +
                '" alt="' +
                esc(caption) +
                '"></a>'
            return (
              '<figure><figcaption>' +
              esc(label) +
              '</figcaption>' +
              photo +
              (description.length ? '<div>' + esc(description.join(' · ')) + '</div>' : '') +
              '</figure>'
            )
          })
          .join('') +
        '</div>'
    } else if (block.startsWith('|')) {
      check(
        lines.length >= 3 && lines.every((line) => line.startsWith('|') && line.endsWith('|')),
        'Malformed table in ' + id,
      )
      const [head, rule, ...rows] = lines.map((line) =>
        line
          .slice(1, -1)
          .split('|')
          .map((s) => s.trim()),
      )
      check(
        rule.every((s) => /^:?-{3,}:?$/.test(s)) &&
          [rule, ...rows].every((r) => r.length === head.length),
        'Misaligned table in ' + id,
      )
      // Comparable thousands in a two-column table get bars with a common zero.
      const chart =
        head.length === 2 && rows.every((row) => /^([≈] *)?\d+(?:\.\d+)?K$/.test(row[1]))
      const values = chart ? rows.map((row) => Number(row[1].replace(/[≈ K]/g, ''))) : []
      const max = Math.max(1, ...values)
      const cell = (value, i) =>
        chart
          ? '<div class="value"><meter aria-hidden="true" value="' +
            values[i] +
            '" max="' +
            max +
            '"></meter><span>' +
            inline(value) +
            '</span></div>'
          : inline(value)
      html +=
        '<div class="grid' +
        (chart ? ' chart' : '') +
        '"><table><thead><tr>' +
        head.map((x) => '<th scope="col">' + inline(x) + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows
          .map(
            (row, i) =>
              '<tr><th scope="row">' +
              inline(row[0]) +
              '</th>' +
              row
                .slice(1)
                .map((x) => '<td>' + cell(x, i) + '</td>')
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>'
    } else {
      check(!/^[-|!>#]/m.test(block), 'Unsupported block in ' + id)
      html += '<p>' + inline(lines.join(' ')) + '</p>'
    }
  }
  if (detail) html += '</div></details>'
  if (section) html += '</section>'
  return { id, title, summary, why, html, media }
}

export function archive() {
  return releases()
    .reverse()
    .map(({ id, date }) => ({
      ...note(readFileSync('patch-' + id + '.md', 'utf8'), id),
      date,
    }))
}
const brand = `<svg aria-hidden="true" width="26" height="31" viewBox="0 0 36 40"><path d="M18 1 27 10 30 31 18 35 6 31 9 10Z" fill="#ffcc70"/><path d="M18 1 27 10 30 31 18 35Z" fill="#c17b35"/><path d="M9 10 18 1 27 10 18 14Z" fill="#ffe6a8"/><path d="M4 33 18 37 32 33" stroke="#ffc566" stroke-width="3" fill="none"/></svg>IOM <span>Tools</span>`
const linkIcon = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 1 0-7-7l-1.6 1.6M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 1 0 7 7l1.6-1.6"/></svg>`
const items = (r) => r.summary.map((b) => '<li>' + inline(b) + '</li>').join('')
const list = (all, id) =>
  all
    .map(
      (r) =>
        `<a href="${idHref(r.id)}" data-note="${r.id}" ${r.id === id ? 'aria-current="page"' : ''}><span>${versionLabel(r.id)}</span>${esc(r.title)}</a>`,
    )
    .join('')
const toc = (all, id) => `<nav class="versions" aria-label="Release archive">${list(all, id)}</nav>`
export function article(r, all) {
  const current = r.id === toolkitVersion,
    pos = all.indexOf(r)
  const prev = all[pos + 1],
    next = all[pos - 1]
  return `<article data-version="${r.id}">
    <div class="hero">
      <div class="meta"><b>${versionLabel(r.id)}</b> ${current ? '<span>Latest</span>' : ''} ${r.date}</div>
      <h1>${esc(r.title)}</h1>
    </div>
    <div class="controls"><a class="action" href="/#game">Open My Game <span>↗</span></a>
    ${r.id === 'v0.7.2' ? '<a class="action" href="/model-study-072">Read the study</a><a class="action" href="/model-study-072.dat" download="IOM-v0.7.2.html">Download report</a>' : ''}
    ${r.id === 'v0.8.0' ? '<a class="action" href="/model-study">Model Report</a><a class="action" href="/model-study.dat" download="IOM-v0.8.0.html">Download report</a>' : ''}
    <button type="button" class="share" data-copy="${site + idHref(r.id)}" hidden>${linkIcon} Copy link</button></div>
    <ul class="highlights">${items(r)}</ul>
    <aside>${inline(r.why)}</aside>
    ${r.html}
    <div class="sources">
      <a href="${repo}CHANGELOG.md#${r.id.replaceAll('.', '')}">Technical changelog ↗</a>
      ${r.id === 'v0.6.0' ? '<a href="' + repo + 'BENCHMARK.md#gleaming-stage-check">Reproduce this check ↗</a>' : ''}
    </div>
    <nav class="adjacent" aria-label="More releases">
      ${prev ? `<a data-note="${prev.id}" href="${idHref(prev.id)}">← ${versionLabel(prev.id)}</a>` : '<span></span>'}
      ${next ? `<a data-note="${next.id}" href="${idHref(next.id)}">${versionLabel(next.id)} →</a>` : '<a href="#top">Back to top ↑</a>'}
    </nav>
  </article>`
}
export function page(all, id = '', offline = false) {
  const r = id ? all.find((v) => v.id === id) : all[0]
  check(r, 'Unknown patch ' + id)
  const name = versionLabel(r.id) + ' · ' + esc(r.title)
  const text = esc(r.summary[0].replaceAll('**', ''))
  const url = site + (id ? idHref(id) : '/patches/')
  const poster = existsSync('patch-' + r.id + '.png') ? r.id : 'share'
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#101118">
<title>${name} · IOM Tools patch notes</title>
<meta name="description" content="${text}"><link rel="canonical" href="${url}">
<meta property="og:title" content="${name}"><meta property="og:type" content="article">
<meta property="og:site_name" content="IOM Tools · Patch notes">
<meta property="og:url" content="${url}"><meta property="og:description" content="${text}">
<meta property="og:image" content="${site}/patches/images/${poster}.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="IOM Tools · Archaeology patch notes">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/patches.css?v=${toolkitVersion}">
<script defer src="/patches.js?v=${toolkitVersion}"></script>
</head>
<body id="top" data-latest="${toolkitVersion}" ${offline ? 'data-preview' : ''}>
<header><div class="bar wrap"><a class="logo" href="/">${brand}</a><a class="brand-note" href="/patches/">Patch notes</a>
<a class="back" href="/#optimizer">Simulator ↗</a></div></header>
<main class="wrap">
<details class="mobile"><summary>All versions <span>${all.length} releases</span></summary>${toc(all, r.id)}</details>
<div class="desktop"><h2>All versions</h2>${toc(all, r.id)}</div>
<div id="reading">${article(r, all)}</div>
</main>
<dialog aria-label="Enlarged screenshot"><form method="dialog"><button>Close ×</button></form><img alt=""><p></p></dialog>
<p role="status" id="status"></p>
</body></html>`
}
export function mediaPath(file) {
  check(
    /^images\/[a-z0-9.-]+\.(?:webp|png|jpg|gif|mp4)$/.test(file) && !file.includes('..'),
    'Invalid patch media',
  )
  if (['images/guide-before.webp','images/guide-after.webp'].includes(file)) return file.slice(7)
  return 'patch-' + file.slice(7)
}
export function buildPatches() {
  const all = archive()
  const pages = new Map([['patches/index.html', page(all)]])
  const media = new Set(['images/share.png'])
  for (const r of all) {
    pages.set('patches/' + r.id + '/index.html', page(all, r.id))
    for (const file of r.media) media.add(file)
    if (existsSync('patch-' + r.id + '.png')) media.add('images/' + r.id + '.png')
  }
  // Keep old bookmarks. Only explicit, known release IDs can become destinations.
  pages.set(
    'changelog.html',
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <title>Patch notes · IOM Tools</title><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/patches.css?v=${toolkitVersion}"><script defer src="/patches.js?v=${toolkitVersion}"></script></head>
    <body data-legacy><main class="wrap"><div><h1><a href="/patches/">Patch notes</a></h1>${toc(all, '')}</div></main></body></html>`,
  )
  const latest = all[0]
  pages.set(
    'patches/summary.json',
    JSON.stringify({
      id: latest.id,
      title: latest.title,
      summary: latest.summary.map((s) => s.replaceAll('**', '')),
      why: latest.why,
    }),
  )
  for (const file of media)
    check(statSync(mediaPath(file)).size <= 750000, 'Compress ' + file + ' to under 750 KB')
  return { pages, media }
}
export function writePatches(out) {
  const { pages, media } = buildPatches()
  mkdirSync(out + '/patches/images', { recursive: true })
  for (const [file, html] of pages) {
    mkdirSync(out + '/' + file.slice(0, file.lastIndexOf('/') + 1), { recursive: true })
    writeFileSync(out + '/' + file, html)
  }
  for (const f of media) copyFileSync(mediaPath(f), out + '/patches/' + f)
}
