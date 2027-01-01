import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { archive, buildPatches, mediaPath, note, page } from './patches.mjs'
import { releases } from './changelog.mjs'
import { toolkitVersion } from './community-rules.js'

test('Every engineering release has a readable player note with its own share URL', () => {
  const { pages, media } = buildPatches()
  const entries = archive()
  assert.equal(entries[0].id, toolkitVersion)
  assert.deepEqual(
    entries.map((e) => e.id),
    releases()
      .reverse()
      .map((e) => e.id),
  )
  const latest = JSON.parse(pages.get('patches/summary.json'))
  assert.equal(latest.id, toolkitVersion)
  assert.equal(latest.title, entries[0].title)
  assert.ok(!pages.get('patches/summary.json').includes('images/'))
  for (const entry of entries) {
    const url = '/patches/' + entry.id + '/'
    const html = pages.get(url.slice(1) + 'index.html')
    assert.ok(html.includes('property="og:url" content="https://iom-tools.pages.dev' + url + '"'))
    assert.ok(html.includes('data-copy="https://iom-tools.pages.dev' + url + '"'))
    assert.ok(html.includes('property="og:description"'))
    const poster = html.match(
      /property="og:image" content="https:\/\/iom-tools.pages.dev\/patches\/([^"]+)/,
    )[1]
    assert.ok(media.has(poster))
    const png = readFileSync(mediaPath(poster))
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
    assert.ok(pages.get('changelog.html').includes('href="' + url + '"'))
    assert.ok(!html.includes('owner_lab_reports'))
    assert.doesNotMatch(html, /1000609|@gmail|IOM-96-|\/admin|owner key|passkey/i)
    assert.doesNotMatch(entry.title, /\[.*\]/)
    assert.equal((html.match(/<h1>/g) || []).length, 1)
  }
  assert.ok(!pages.get('patches/index.html').includes('passkey'))
})
test('Notes escape plain text and reject unsupported file paths, empty summaries and broken tables', () => {
  const base = '# Test <em>x</em>\n\n- One\n- Two\n\n> Why\n\n'
  const untrusted = note(base + '### More\n\n<script>Hi</script>', 'test')
  assert.ok(page([untrusted], 'test').includes('&lt;em&gt;'))
  assert.match(untrusted.html, /&lt;script&gt;/)
  for (const invalid of [
    '![x](../file.json)',
    '![x](patch-../../file.png)',
    '![x](https://example.com/file.jpg)',
    '| A | B |\n| --- | --- |\n| C |',
    '![x](patch-something.svg)',
  ])
    assert.throws(() => note(base + invalid, 'test'))
  assert.throws(() => note('# Missing', 'test'))
  const gif = note(base + '![Show motion](patch-motion.gif)', 'test')
  assert.ok(gif.html.includes('Open recording') && !gif.html.includes('<img'))
})
test('Gleaming walkthrough matches its own 16 displayed block rewards', () => {
  const r = archive().find((r) => r.id === 'v0.6.0')
  const cells = [...r.html.matchAll(/<td>(\d+)<\/td><td>([0-9,.]+)<\/td>/g)]
  assert.equal(
    cells.reduce((n, m) => n + Number(m[1]), 0),
    16,
  )
  const xp = cells.reduce((n, m) => n + Number(m[1]) * Number(m[2].replaceAll(',', '')), 0)
  assert.equal(xp.toFixed(3), '7957.323')
  assert.equal((xp * 5.07).toFixed(3), '40343.628')
  assert.match(r.html, /7,957\.323/)
  assert.match(r.html, /40,343\.628/)
})

test('The 0.7 study pairs silent clips with stills and a downloadable report', () => {
  const { pages, media } = buildPatches()
  const body = pages.get('patches/v0.7.2/index.html')
  assert.match(body, /href="\/model-study-072\.dat" download=/)
  assert.equal((body.match(/<video controls muted playsinline preload="none"/g) || []).length, 2)
  for (const name of ['rare', 'legendary']) {
    assert(media.has('images/' + name + '.mp4'))
    for (const state of ['before','after']) assert(media.has('images/' + name + '-' + state + '.webp'))
  }
})

test('The stacking release opens the current study and leaves the previous one archived', () => {
  const {pages} = buildPatches()
  for (const [version,slug] of [['v0.7.2','model-study-072'], ['v0.8.0','model-study']]) {
    const doc = pages.get('patches/'+version+'/index.html')
    assert.ok(doc.includes(`href="/${slug}"`))
    assert.ok(doc.includes(`href="/${slug}.dat" download="IOM-${version}.html"`))
  }
})

test('Happy New Years appears in the article, archive, footer and technical changelog', () => {
  const id = 'v0.8.0'
  const { pages } = buildPatches()
  assert.equal(releases().find(r => r.id === id).title, 'Happy New Years')
  assert.match(pages.get('patches/' + id + '/index.html'), /<h1>Happy New Years<\/h1>/)
  assert.match(pages.get('patches/index.html'), /Happy New Years/)
  const summary = JSON.parse(pages.get('patches/summary.json'))
  if (summary.id === id) assert.equal(summary.title, 'Happy New Years')
})
