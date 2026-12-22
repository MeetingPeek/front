import test from 'node:test'
import assert from 'node:assert/strict'
import { layerChanges, stacked, topZ } from '../src/canvas/layers.js'
import { createOutbox } from '../src/canvas/outbox.js'

const ids = list => stacked(list).map(el => el.id).join('')
const apply = (list, changes) => list.map(el => ({ ...el, ...changes.find(c => c.id === el.id)?.changes }))
const board = [{ id: 'a', z: 0 }, { id: 'b', z: 0 }, { id: 'c' }, { id: 'd', z: 0 }]

test('순서를 정하지 않았으면 만든 순서대로 쌓인다', () => {
  assert.equal(ids(board), 'abcd')
})

test('여러 개를 맨 앞·맨 뒤로 보내도 고른 것끼리의 순서는 그대로다', () => {
  assert.equal(ids(apply(board, layerChanges(board, ['c', 'a'], 'front'))), 'bdac')
  assert.equal(ids(apply(board, layerChanges(board, ['d', 'b'], 'back'))), 'bdac')
})

test('이미 맨 앞이거나 맨 뒤면 보낼 수정이 없다', () => {
  assert.deepEqual(layerChanges(board, ['d'], 'front'), [])
  assert.deepEqual(layerChanges(board, ['b', 'a'], 'back'), [])
  assert.deepEqual(layerChanges(board, ['a', 'b', 'c', 'd'], 'front'), [])
})

test('앞으로 보낸 요소가 있어도 새 요소는 그 위에 생긴다', () => {
  const raised = apply(board, layerChanges(board, ['a'], 'front'))
  assert.equal(ids([...raised, { id: 'n', z: topZ(raised) }]), 'bcdan')
  // 모두 뒤로 보낸 보드에서도 새 요소가 맨 앞이다.
  assert.equal(topZ([{ id: 'a', z: -3 }]), 0)
})

test('생성 요청에는 기본값이 아닌 z만 담는다', () => {
  const sent = []
  let n = 0
  const outbox = createOutbox({ send: body => sent.push(body), newOpId: () => 'op' + ++n })
  outbox.setConnected(true)
  outbox.push({ kind: 'create', element: { id: 'x', type: 'diamond', x: 1, z: 0 } })
  outbox.push({ kind: 'create', element: { id: 'y', type: 'rect', x: 1, z: 2 } })
  assert.deepEqual(sent.map(b => [b.elementType, b.data]), [['DIAMOND', { x: 1 }], ['RECT', { x: 1, z: 2 }]])
})
