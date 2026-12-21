import test from 'node:test'
import assert from 'node:assert/strict'
import { boxFrom, hitBox, toggle } from '../src/canvas/selection.js'

const memo = (id, x, y) => ({ id, type: 'memo', x, y, width: 100, height: 80 })
const LIST = [
  memo('a', 0, 0),
  memo('b', 300, 0),
  { id: 'line', type: 'arrow', x: 0, y: 300, width: 200, height: 0, points: [[0, 0], [200, 0]] },
]

test('Ctrl/Shift+클릭은 고른 것에 더하거나 뺀다', () => {
  assert.deepEqual(toggle([], 'a'), ['a'])
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(toggle(['a', 'b'], 'a'), ['b'])
})

test('어느 방향으로 끌어도 같은 상자가 된다', () => {
  assert.deepEqual(boxFrom(50, 60, 10, 20), { x: 10, y: 20, width: 40, height: 40 })
  assert.deepEqual(boxFrom(10, 20, 50, 60), boxFrom(50, 60, 10, 20))
})

test('범위 선택은 상자에 조금이라도 닿은 요소를 고르고, 먼저 고른 것은 남긴다', () => {
  assert.deepEqual(hitBox(LIST, boxFrom(90, 70, 120, 90)), ['a'])
  assert.deepEqual(hitBox(LIST, boxFrom(50, 10, 350, 20)), ['a', 'b'])
  assert.deepEqual(hitBox(LIST, boxFrom(150, 10, 250, 20)), [])
  assert.deepEqual(hitBox(LIST, boxFrom(150, 10, 250, 20), ['b']), ['b'])
  assert.deepEqual(hitBox(LIST, boxFrom(100, 290, 120, 310), ['a']), ['a', 'line']) // 높이 0인 화살표도 잡힌다
})
