import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOp } from '../src/canvas/ops.js'
import { createUndoHistory, inverseOf, stepFor } from '../src/canvas/undo.js'

// 작은 보드: 화면처럼 조작을 기록하고 보낸다(edit). 되돌리기는 기록하지 않고 보낸 뒤 반대쪽에 쌓는다.
function board() {
  const state = { elements: {}, order: [] }
  const history = createUndoHistory(3)
  let n = 0
  const newId = () => `new${++n}`
  const lookup = id => state.elements[id]
  const edit = ops => history.push(ops.map(op => {
    const step = stepFor(op, op.kind === 'create' ? null : lookup(op.id))
    applyOp(state, op)
    return step
  }))
  const run = direction => {
    const taken = history.take(direction, lookup, newId)
    if (!taken) return null
    const opposite = taken.ops.map(op => {
      const step = stepFor(op, op.kind === 'create' ? null : lookup(op.id))
      applyOp(state, op)
      return step
    })
    history.settle(direction, opposite)
    return taken
  }
  return { state, history, edit, run, lookup }
}

test('만들기·옮기기·색 바꾸기를 차례로 되돌리고 다시 실행한다', () => {
  const b = board()
  b.edit([{ kind: 'create', element: { id: 'a', type: 'rect', x: 0, y: 0, width: 10, height: 10 } }])
  b.edit([{ kind: 'update', id: 'a', changes: { x: 50, y: 60 } }])
  b.edit([{ kind: 'update', id: 'a', changes: { fill: 'blue' } }])
  b.run('undo')
  assert.equal(b.lookup('a').fill, 'white')
  b.run('undo')
  assert.deepEqual([b.lookup('a').x, b.lookup('a').y], [0, 0])
  b.run('undo')
  assert.equal(b.lookup('a'), undefined)
  assert.equal(b.history.canUndo, false)
  // 다시 실행: 지운 요소는 새 번호로 되살아나고, 뒤 기록도 새 번호를 따라간다
  b.run('redo')
  const revived = b.state.order[0]
  assert.notEqual(revived, 'a')
  b.run('redo')
  b.run('redo')
  assert.deepEqual([b.lookup(revived).x, b.lookup(revived).fill], [50, 'blue'])
  assert.equal(b.history.canRedo, false)
})

test('여러 요소를 함께 옮긴 것은 한 번에 되돌린다', () => {
  const b = board()
  b.edit([
    { kind: 'create', element: { id: 'a', type: 'rect', x: 0, y: 0 } },
    { kind: 'create', element: { id: 'b', type: 'ellipse', x: 100, y: 0 } },
  ])
  b.edit([{ kind: 'update', id: 'a', changes: { x: 10 } }, { kind: 'update', id: 'b', changes: { x: 110 } }])
  b.run('undo')
  assert.deepEqual([b.lookup('a').x, b.lookup('b').x], [0, 100])
})

test('지운 메모를 되돌리면 같은 내용과 색으로 새 요소가 생긴다', () => {
  const b = board()
  b.edit([{ kind: 'create', element: { id: 'm', type: 'memo', x: 5, y: 5, text: '안건', fill: 'pink' } }])
  b.edit([{ kind: 'delete', id: 'm' }])
  b.run('undo')
  const [id] = b.state.order
  assert.equal(id, 'new1')
  assert.deepEqual([b.lookup(id).text, b.lookup(id).fill, b.lookup(id).x], ['안건', 'pink', 5])
})

test('내가 바꾼 뒤 다른 사람이 같은 속성을 바꿨으면 그 요소는 되돌리지 않는다', () => {
  const b = board()
  b.edit([{ kind: 'create', element: { id: 'a', type: 'rect', x: 0, y: 0 } }])
  b.edit([{ kind: 'update', id: 'a', changes: { fill: 'blue' } }])
  applyOp(b.state, { kind: 'update', id: 'a', changes: { fill: 'green' } }) // 다른 참여자
  const taken = b.run('undo')
  assert.deepEqual(taken.skipped, ['changed'])
  assert.equal(b.lookup('a').fill, 'green')
})

test('다른 사람이 지운 요소는 건너뛰고, 본문 되돌리기에는 지금 버전을 붙인다', () => {
  const step = stepFor({ kind: 'update', id: 'm', changes: { text: '새 글' } }, { id: 'm', type: 'memo', text: '옛 글', version: 1 })
  assert.deepEqual(inverseOf(step, () => undefined, () => 'x'), { skipped: 'gone' })
  const now = { id: 'm', type: 'memo', text: '새 글', version: 4 }
  assert.deepEqual(inverseOf(step, () => now, () => 'x').op, { kind: 'update', id: 'm', changes: { text: '옛 글' }, baseVersion: 4 })
})

test('만들기 되돌리기는 일반 삭제와 구분하고, 실패해서 요소가 남으면 다시 만들지 않는다', () => {
  const element = { id: 'm', type: 'memo', text: '팀원이 편집한 메모', version: 2 }
  const created = stepFor({ kind: 'create', element })
  const { op } = inverseOf(created, () => element)
  assert.deepEqual(op, { kind: 'delete', id: 'm', baseVersion: 2, undoCreate: true })

  const deleted = stepFor(op, element)
  assert.deepEqual(inverseOf(deleted, () => element, () => 'new'), { skipped: 'changed' })
  const revived = inverseOf(deleted, () => undefined, () => 'new').op
  assert.equal(revived.kind, 'create')
  // 원본의 마지막 순번은 서버가 채우므로 번호만 보낸다.
  assert.deepEqual(revived.restoredFrom, { elementId: 'm' })
})

test('새 조작을 하면 다시 실행할 것들은 사라지고, 기록은 정한 개수까지만 남는다', () => {
  const b = board()
  for (const id of ['a', 'b', 'c', 'd']) b.edit([{ kind: 'create', element: { id, type: 'rect' } }])
  b.run('undo')
  b.run('undo')
  b.run('undo')
  assert.equal(b.history.canUndo, false) // 4개 중 3개만 기억(제한 3)
  assert.equal(b.state.order.length, 1)
  b.edit([{ kind: 'create', element: { id: 'e', type: 'rect' } }])
  assert.equal(b.history.canRedo, false)
})
