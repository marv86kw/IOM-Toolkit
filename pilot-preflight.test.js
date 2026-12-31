import test from 'node:test'
import assert from 'node:assert/strict'
import { backupCheck, imported, packet, sample } from './pilot-data.js'
import { contribution } from './submission.js'
import { blank } from './profile.js'
import { player } from './player.js'

const p = { ...blank(), level: 65, record: 80, stats: [15, 50, 0, 0, 0, 0, 0], up: {3: 49, 14: 20, 26: 5, 28: 10} }
p.ext.bonker = 1
const base = imported(JSON.stringify({format: 'iom-tools/1', profile: p}))
const stamina = player(p).stamina

test('Test Data shows the saved split and max stamina with its bonuses', () => {
  const details = backupCheck(base)
  assert.equal(details.stamina, stamina)
  assert.equal(details.split, 'Str 15 · Agi 50 · Per 0 · Int 0 · Luck 0 · Div 0 · Corr 0')
  assert.equal(details.mismatch, false)
  assert.equal(backupCheck({kind: 'game'}), null)
  assert.equal(backupCheck(undefined), null)
})

test('a stale setup is caught on either capture or both, missing readings stay optional', () => {
  const match = stamina.toLocaleString('en-US')
  const check = (a,b) => backupCheck(base, {before:{maxStamina:a},after:{maxStamina:b}})
  assert.equal(check(match,match).mismatch,false)
  assert.equal(check('',match).mismatch,false)
  assert.equal(check(match,null).mismatch,false)
  for (const args of [['555','555'], [match,'555'], ['555',match], ['555',null], [null,'555']]) {
    assert.equal(check(...args).mismatch,true)
  }
})

test('reader-only report carries one pair, no build and no previous samples', () => {
  const pair = {
    before:{bank:'9000',com:'350',maxStamina:'555'},
    after:{bank:'1000',com:'480',maxStamina:'555'},
  }
  const entry = sample(pair, {}, {mode:'rabbit',taps:'none',seconds:null})
  assert.equal(backupCheck(base,entry.digsite).mismatch,true)
  const report = packet({},[entry])
  const safe = contribution(report.profile,report.windows)
  assert.deepEqual(safe.profile,{})
  assert.equal(safe.windows.length,1)
  assert.equal(safe.windows[0].rows.com.delta,130)
  assert.equal(safe.windows[0].digsite.before.maxStamina,'555')
})
