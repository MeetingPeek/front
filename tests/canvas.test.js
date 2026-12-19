import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useCanvasStore } from '../src/canvas/store.js'
import { strokeFromPoints } from '../src/canvas/ops.js'

function freshStore() {
  setActivePinia(createPinia())
  return useCanvasStore()
}

test('create는 기본값을 채워 요소를 만들고 version 1로 시작한다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'm1', type: 'memo', x: 10, y: 20, text: '안녕' } })
  assert.deepEqual(store.elements.m1, {
    id: 'm1', type: 'memo', x: 10, y: 20, width: 0, height: 0, text: '안녕', points: [], version: 1,
  })
  assert.equal(store.list.length, 1)
})

test('update는 지정한 속성만 바꾸고 version을 올린다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'r1', type: 'rect', x: 0, y: 0, width: 100, height: 50 } })
  store.apply({ kind: 'update', id: 'r1', changes: { x: 40, y: 30 } })
  store.apply({ kind: 'update', id: 'r1', changes: { width: 120 } })
  const r = store.elements.r1
  assert.deepEqual([r.x, r.y, r.width, r.height, r.version], [40, 30, 120, 50, 3])
})

test('delete는 요소를 지우고 생성 순서는 유지된다', () => {
  const store = freshStore()
  for (const id of ['a', 'b', 'c']) store.apply({ kind: 'create', element: { id, type: 'rect' } })
  store.apply({ kind: 'delete', id: 'b' })
  assert.deepEqual(store.list.map(el => el.id), ['a', 'c'])
})

test('잘못된 op는 상태를 바꾸지 않고 오류를 낸다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'a', type: 'memo' } })
  const before = JSON.parse(JSON.stringify(store.elements))
  const bad = [
    { kind: 'create', element: { id: 'a', type: 'memo' } },
    { kind: 'create', element: { id: 'x', type: 'triangle' } },
    { kind: 'update', id: 'nope', changes: { x: 1 } },
    { kind: 'update', id: 'a', changes: { type: 'rect' } },
    { kind: 'delete', id: 'nope' },
    { kind: 'move', id: 'a' },
  ]
  for (const op of bad) assert.throws(() => store.apply(op))
  assert.deepEqual(store.elements, before)
})

test('펜 획은 원점 기준 상대 좌표로 저장되고 op의 배열을 공유하지 않는다', () => {
  const store = freshStore()
  const element = strokeFromPoints('s1', [[110, 205], [130, 200], [150, 240]])
  store.apply({ kind: 'create', element })
  const s = store.elements.s1
  assert.deepEqual([s.x, s.y, s.width, s.height], [110, 200, 40, 40])
  assert.deepEqual(s.points, [[0, 5], [20, 0], [40, 40]])
  element.points[0][0] = 999
  assert.equal(s.points[0][0], 0)
})
