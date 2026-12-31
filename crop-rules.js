import { blockIDs, upgrades } from './tables.js'
import { readings } from './infer.js'

// Every payload is a single previewed RGB tile. No file container or metadata.
export const sizes = { stat: [338, 24], card: [64, 94], total: [338, 24], upgrade: [354, 59] }
export function cleanTile(body) {
  const { kind, key, before, after, rgb } = body
  function fail() {
    throw Error('Invalid debug crop.')
  }
  if (
    body.format !== 'iom-crop/1' ||
    body.consent !== true ||
    !Object.hasOwn(sizes, kind) ||
    typeof kind !== 'string' ||
    typeof key !== 'string'
  )
    fail()
  if (kind === 'stat' && !['record', 'level'].includes(key) && !Object.hasOwn(readings, key)) fail()
  if (kind === 'card' && !blockIDs.includes(key)) fail()
  if (kind === 'total' && key !== 'totalInf') fail()
  if (kind === 'upgrade' && !Object.hasOwn(upgrades, key)) fail()
  const [w, h] = sizes[kind]
  const max =
    kind === 'card' ? 4 : kind === 'upgrade' ? upgrades[key][1] : kind === 'total' ? 100000 : 1e9
  const valid = (v) =>
    Number.isFinite(v) &&
    v >= 0 &&
    v <= max &&
    (kind === 'stat' ? Number(v.toFixed(2)) === v : Number.isInteger(v))
  if (!valid(after) || before === after || (before !== null && !valid(before))) fail()
  if (typeof rgb !== 'string' || rgb.length !== w * h * 4 || !/^[A-Za-z0-9+/]+$/.test(rgb)) fail()
  return { kind, key, before, after, rgb }
}
