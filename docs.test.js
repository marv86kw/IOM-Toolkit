import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { releases } from './changelog.mjs'
import { toolkitVersion } from './community-rules.js'
import { modelGuide } from './model-guide.js'
import { iterations, samples } from './scoring.js'

const notes = readFileSync('CHANGELOG.md', 'utf8')
const readme = readFileSync('README.md', 'utf8')

test('Every version is linkable in launch order and the latest one matches the app', () => {
  const entries = releases()
  const ids = entries.map((e) => e.id)
  assert.deepEqual(ids.slice(0, 10), [
    'launch',
    'v0.1.0',
    'v0.1.1',
    'v0.1.2',
    'v0.1.3',
    'v0.2.0',
    'v0.3.0',
    'v0.4.0',
    'v0.4.1',
    'v0.4.2',
  ])
  assert.equal(ids.at(-1), toolkitVersion)
  assert.match(notes, /SimenB/)
  assert.match(notes, /Block Bonker/)
  assert.equal(entries.flatMap((e) => e.items).length, notes.match(/^- /gm).length)
  assert.throws(() => releases(notes.replace(toolkitVersion, 'v0.0.0')))
  assert.throws(() => releases(notes.replace('## v0.1.2', '## v0.1.1')))
})

test('README links resolve and public notes exclude operations instructions', () => {
  const anchors = [...notes.matchAll(/^## (\S+)/gm)].map((m) =>
    m[1].toLowerCase().replaceAll('.', ''),
  )
  for (const [, file, anchor] of readme.matchAll(/\]\(([^:#)]+)(?:#([^)]+))?\)/g)) {
    assert.ok(existsSync(file), file)
    if (anchor) assert.ok(anchors.includes(anchor), anchor)
  }
  assert.doesNotMatch(
    readme + notes + modelGuide('normal', 1000),
    /\/admin|ownerPublic|login|signing key|private key|iom-owner|saudkw|@gmail/i,
  )
})

test('Model guide uses actual per-pass counts for presets and custom iterations', () => {
  for (const mode of Object.keys(iterations)) {
    for (const n of [iterations[mode], 100, 1337, 20000]) {
      const guide = modelGuide(mode, n)
      const digs = [...guide.matchAll(/<td>([\d,]+)<\/td><\/tr>/g)].map((m) =>
        Number(m[1].replaceAll(',', '')),
      )
      assert.deepEqual(digs, samples(mode, n))
    }
    assert.match(modelGuide(mode, NaN), /defaults/)
  }
})
