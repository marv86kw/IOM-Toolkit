import test from 'node:test'
import assert from 'node:assert/strict'
import { setupPrompt } from './intake.js'
import { imported } from './pilot-data.js'
import { blank, parseSave } from './profile.js'
const game = JSON.stringify({ version: 'v2.2.66', stats: { obelisk_level: 10 } })

test('game exports need both screenshots and a review regardless of upload order', () => {
  const base = imported(game)
  const shots = { screen: { level: 10 }, cards: { dirt1: 1 } }
  assert.equal(setupPrompt({}), 'Paste your game JSON')
  assert.equal(setupPrompt(shots), 'Paste your game JSON')
  assert.equal(setupPrompt({ base }), 'Add miner stats')
  assert.equal(setupPrompt({ base, screen: shots.screen }), 'Add block cards')
  assert.equal(setupPrompt({ base, ...shots }), 'Review your setup')
  assert.equal(setupPrompt({ base, ...shots, checkedStats: true }), 'Review your setup')
  assert.equal(setupPrompt({ base, ...shots, checkedStats: true, verifiedCards: true }), '')
})
test('full backups and explicitly chosen reader tests can skip setup', () => {
  const base = imported(JSON.stringify({ format: 'iom-tools/1', profile: blank() }))
  assert.equal(setupPrompt({ base }), '')
  assert.equal(setupPrompt({}, true), '')
})
test('importing bonuses after a scan preserves the scanned draft', () => {
  const draft = blank()
  draft.cards.dirt1 = 2
  draft.level = 14
  const next = parseSave(game, draft)
  assert.equal(next.cards.dirt1, 2)
  assert.equal(next.level, 14)
  assert.equal(next.ext.obelisk, 10)
})
