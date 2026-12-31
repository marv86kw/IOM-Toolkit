import test from 'node:test'
import assert from 'node:assert/strict'
import { dinoRows, exampleDino } from './dino-view.js'
import { dinoSearch } from './dino.js'
import { cleanFeedback } from './community-rules.js'

const fake = (stat, rate = 5) => ({ stats: [stat, 50 - stat, 0, 0, 30, 0, 0], rate })

test('Dino shows each exact allocation once, with every goal, even when the displayed rates tie', () => {
  for (let i = 0; i < 27; i++) {
    const a = [1, 3, 9].map((n) => Math.floor(i / n) % 3)
    const rows = dinoRows({ current: fake(a[0]), pick: fake(a[1]), depth: fake(a[2]) })
    assert.equal(rows.length, new Set(a).size)
    for (const [index, label] of ['Your split', 'Dino XP', 'Stage clears'].entries()) {
      const row = rows.find((r) => r.label.split(' + ').includes(label))
      assert.equal(row.i, a.indexOf(a[index]))
      assert.equal(row.k, ['current', 'pick', 'depth'][row.i])
    }
  }
})

test('Quick and zero-XP runs never turn a fallback into a Dino recommendation', () => {
  assert.equal(dinoRows({ only: true, current: fake(1) })[0].label, 'Your split')
  const rows = dinoRows({ current: fake(1, 0), pick: fake(1, 0), depth: fake(2, 0) })
  assert.deepEqual(
    rows.map((r) => r.label),
    ['Your split', 'Stage clears'],
  )
})

test('The shipped example combines both goals and preserves the selected result', () => {
  const r = dinoSearch({ profile: exampleDino(), seed: 21670, n: 600 })
  assert.deepEqual(r.depth.stats, r.pick.stats)
  const rows = dinoRows(r)
  assert.equal(rows.length, 2)
  assert.equal(rows[1].label, 'Dino XP + Stage clears')
  assert.equal(r[rows[1].k].rate, r.pick.rate)
})

test('Dino is a recognized private feedback source', () => {
  const note = cleanFeedback({
    kind: 'feedback',
    area: 'Dino',
    message: 'Test',
    id: crypto.randomUUID(),
    publish: false,
  })
  assert.equal(note.area, 'Dino')
  assert.equal(note.publish, false)
})
