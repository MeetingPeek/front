import test from 'node:test'
import assert from 'node:assert/strict'
import { anchorsFor, anchorsNear, nearestAnchor } from '../src/canvas/snap.js'

const box = { x: 100, y: 100, width: 200, height: 100 }
const has = (type, x, y) => anchorsFor({ ...box, type }).some(a => a.x === x && a.y === y)

test('사각형과 메모는 변 가운데와 모서리, 원은 상하좌우만 붙는다', () => {
  for (const type of ['rect', 'memo']) assert.deepEqual([has(type, 200, 100), has(type, 300, 200)], [true, true])
  assert.deepEqual([has('ellipse', 200, 100), has('ellipse', 300, 200)], [true, false])
})

test('마름모는 네 꼭짓점과 네 변의 가운데에 붙는다', () => {
  assert.deepEqual([has('diamond', 200, 100), has('diamond', 250, 125), has('diamond', 300, 200)], [true, true, false])
})

test('화살표, 펜, 텍스트에는 붙지 않는다', () => {
  for (const type of ['arrow', 'stroke', 'text']) assert.deepEqual(anchorsFor({ ...box, type }), [])
})

test('가까운 도형에서 반경 안의 가장 가까운 점에 붙고, 멀면 붙지 않는다', () => {
  const far = { ...box, x: 1000, type: 'rect' }
  const at = p => nearestAnchor(anchorsNear([{ ...box, id: 'r', type: 'rect' }, far], p, 20), p, 10)
  assert.deepEqual(at({ x: 206, y: 95 }), { x: 200, y: 100, link: { elementId: 'r', x: 0.5, y: 0 } })
  assert.equal(at({ x: 215, y: 100 }), null)
  assert.equal(at({ x: 600, y: 600 }), null)
})
