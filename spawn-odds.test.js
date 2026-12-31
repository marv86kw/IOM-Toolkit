import test from 'node:test'
import assert from 'node:assert/strict'
import { distribution, unlocks, layouts, blockIDs } from './tables.js'

// https://shminer.miraheze.org/wiki/Archaeology/Stats#Block_Spawn_Chance
// Revision 25585. Per slot, with Divine unlocked at S50. Boss boards override these.
// Start, Dirt, Common, Rare, Epic, Legendary, Mythic, Divine (percent).
const wiki = [
  [1, 28.57, 14.29, 0, 0, 0, 0, 0],
  [3, 25.4, 12.7, 11.11, 0, 0, 0, 0],
  [5, 25.52, 10.94, 12.5, 0, 0, 0, 0],
  [6, 22.97, 9.84, 11.25, 10.0, 0, 0, 0],
  [10, 23.41, 8.78, 9.88, 11.11, 0, 0, 0],
  [12, 21.74, 8.15, 9.17, 10.32, 7.14, 0, 0],
  [15, 21.27, 7.98, 8.97, 11.54, 7.69, 0, 0],
  [20, 19.5, 7.31, 8.23, 12.34, 8.64, 5.0, 0],
  [25, 18.47, 7.92, 9.05, 12.06, 10.56, 5.0, 0],
  [30, 18.1, 9.05, 7.92, 11.88, 11.88, 5.0, 0],
  [50, 16.53, 8.26, 9.64, 13.5, 11.57, 5.44, 2.0],
  [60, 16.49, 8.25, 9.62, 13.47, 11.54, 5.43, 2.22],
  [70, 16.39, 9.83, 9.83, 11.47, 11.47, 5.74, 2.5],
  [100, 15.7, 9.42, 9.42, 10.99, 12.82, 6.9, 3.33],
  [150, 13.5, 8.1, 9.72, 11.67, 14.0, 9.33, 6.67],
]

test('Conditional rarity rolls reproduce all 15 published spawn bands within display precision', () => {
  for (let stage = 1; stage <= 151; stage++) {
    const [, ...target] = wiki.findLast(([from]) => from <= stage)
    const [, odds] = distribution.find(([from]) => from <= stage)
    let remaining = 100
    for (let k = 6; k >= 0; k--) {
      const pct = stage < unlocks[k][0] ? 0 : remaining / odds[k]
      assert.ok(Math.abs(target[k] - pct) <= 0.005000001, 'Stage ' + stage + ', rarity ' + k)
      remaining -= pct
    }
    assert.ok(remaining > 0, 'Ordinary boards allow empty slots')
  }
})

// The wiki is silent about differences between Ascensions. The A2 counts on
// S34 and S74 differ from the table. S80 is absent. See in-game checks below.
const agreed = {
  11: [24, 0, 0, 0, 0, 0, 0],
  17: [0, 24, 0, 0, 0, 0, 0],
  23: [24, 0, 0, 0, 0, 0, 0],
  25: [0, 0, 24, 0, 0, 0, 0],
  29: [0, 0, 0, 24, 0, 0, 0],
  31: [0, 0, 0, 0, 24, 0, 0],
  35: [0, 0, 24, 0, 0, 0, 0],
  41: [0, 0, 0, 24, 0, 0, 0],
  44: [0, 0, 0, 0, 24, 0, 0],
  49: [6, 6, 6, 0, 0, 6, 0],
  95: [0, 24, 0, 0, 0, 0, 0],
  98: [0, 0, 0, 0, 0, 24, 0],
  99: [0, 4, 4, 4, 4, 4, 4],
  110: [0, 0, 24, 0, 0, 0, 0],
  125: [0, 0, 0, 24, 0, 0, 0],
  135: [0, 0, 0, 0, 24, 0, 0],
  140: [0, 0, 0, 0, 0, 24, 0],
  149: [0, 0, 0, 0, 0, 0, 24],
}
test('The 18 undisputed A2 boss layouts reproduce the published rarity counts', () => {
  for (const [stage, counts] of Object.entries(agreed)) {
    const layout = layouts[1][stage]
    const slots = Array.isArray(layout) ? layout : Array(24).fill(layout)
    assert.equal(slots.length, 24)
    const observed = Array(7).fill(0)
    for (const id of slots) {
      const index = blockIDs.indexOf(id)
      assert.ok(index >= 0)
      observed[index % 7]++
    }
    assert.deepEqual(observed, counts, 'Stage ' + stage)
  }
})

// Checked against recorded A2 boards. Only the indices and block types
// belong here. Source footage stays private.
test('A2 dig footage supports Mythic centers on S34, two Divines on S74 and Dirt on S80', () => {
  const board = (n) =>
    Array.isArray(layouts[1][n]) ? layouts[1][n] : Array(24).fill(layouts[1][n])
  const common = Array(24).fill('com3')
  for (const k of [8, 9, 14, 15]) common[k] = 'myth1'
  assert.deepEqual(board(34), common)
  const dirt = Array(24).fill('dirt3')
  assert.deepEqual(board(80), dirt)
  dirt[20] = dirt[21] = 'div1'
  assert.deepEqual(board(74), dirt)
})
