import test from 'node:test'
import assert from 'node:assert/strict'
import { followLinks } from '../src/canvas/links.js'
import { applyOp, arrowFromPoints } from '../src/canvas/ops.js'
import { createOutbox } from '../src/canvas/outbox.js'
import { UNDO_LIMIT, createUndoHistory, inverseOf, stepFor } from '../src/canvas/undo.js'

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

// 회의 보드: 요소를 만들 때마다 서버가 새 번호를 주고, 도형을 지우면 남은 화살표의 연결을 끊는다(back docs/canvas.md).
function liveBoard() {
  const server = { elements: {}, order: [] }
  const queue = []
  let n = 0
  let serverId = 0
  const outbox = createOutbox({ send: body => queue.push(body), newOpId: () => `op${++n}` })
  outbox.setConnected(true)
  const rid = id => outbox.resolveId(id)
  const lookup = id => outbox.layer(server).elements[rid(id)]
  const history = createUndoHistory(UNDO_LIMIT, rid)
  const newId = () => `tmp${++n}`
  const isArrow = id => lookup(id)?.type === 'arrow'
  // 서버가 보낸 순서대로 처리하고 확인 응답을 준다.
  function sync() {
    while (queue.length) {
      const body = queue.shift()
      let el = body.elementId
      if (body.type === 'ELEMENT_CREATE') {
        el = ++serverId
        applyOp(server, { kind: 'create', element: { ...body.data, type: body.elementType.toLowerCase(), id: el } })
      } else if (body.type === 'ELEMENT_UPDATE') {
        applyOp(server, { kind: 'update', id: String(el), changes: body.data })
      } else {
        for (const other of Object.values(server.elements)) {
          for (const k of ['startLink', 'endLink']) if (other[k]?.elementId === el) other[k] = null
        }
        applyOp(server, { kind: 'delete', id: String(el) })
      }
      outbox.ack({ clientOperationId: body.clientOperationId, event: { seq: ++n, el } })
      outbox.settle(n)
    }
  }
  const send = ops => ops.map(op => {
    const step = stepFor(op, op.kind === 'create' ? null : lookup(op.id))
    outbox.push(op.kind === 'delete' && isArrow(op.id) ? { ...op, deletesArrow: true } : op)
    return step
  })
  const edit = ops => {
    history.push(send(ops))
    sync()
  }
  const run = direction => {
    const taken = history.take(direction, lookup, newId)
    const deletes = taken.ops.filter(op => op.kind === 'delete').sort((a, b) => isArrow(b.id) - isArrow(a.id))
    history.settle(direction, send([...deletes, ...taken.ops.filter(op => op.kind !== 'delete')]))
    sync()
    return taken
  }
  const all = type => server.order.map(id => server.elements[id]).filter(el => el.type === type)
  return { server, edit, run, all, resolve: outbox.resolveId }
}
const shapeAt = (id, x) => ({ kind: 'create', element: { id, type: 'rect', x, y: 0, width: 100, height: 100 } })
const arrowBetween = (from, to) => ({
  kind: 'create',
  element: {
    ...arrowFromPoints('line', [100, 50], [300, 50]),
    startLink: { elementId: from, x: 1, y: 0.5 },
    endLink: { elementId: to, x: 0, y: 0.5 },
  },
})
const linkIds = arrow => [arrow.startLink, arrow.endLink].map(link => link && String(link.elementId))

test('도형과 화살표를 한 번에 만들고 되돌렸다가 다시 실행하면 화살표가 새 도형에 붙는다', () => {
  const b = liveBoard()
  b.edit([shapeAt('a', 0), shapeAt('b', 300), arrowBetween('a', 'b')])
  assert.deepEqual(linkIds(b.all('arrow')[0]), ['1', '2'])
  // 여러 번 되풀이해도 늘 지금 있는 도형을 가리킨다
  for (let i = 0; i < 3; i++) {
    b.run('undo')
    assert.equal(b.server.order.length, 0)
    b.run('redo')
    const [from, to] = [0, 300].map(x => b.all('rect').find(el => el.x === x).id)
    assert.notEqual(from, '1')
    assert.deepEqual(linkIds(b.all('arrow')[0]), [from, to])
  }
  // 새 도형을 옮기면 화살표 끝이 따라간다
  const moved = b.all('rect').find(el => el.x === 300)
  b.edit([{ kind: 'update', id: moved.id, changes: { x: 500 } }])
  const arrow = followLinks(b.server.order.map(id => b.server.elements[id])).find(el => el.type === 'arrow')
  assert.equal(arrow.x + arrow.points[1][0], 500)
})

test('함께 지운 도형과 화살표는 어느 쪽을 먼저 지웠든 서로 붙은 채 되살아난다', () => {
  for (const ids of [['1', '2', '3'], ['3', '1', '2']]) {
    const b = board()
    b.edit([shapeAt('1', 0), shapeAt('2', 300), { ...arrowBetween('1', '2'), element: { ...arrowBetween('1', '2').element, id: '3' } }])
    b.edit(ids.map(id => ({ kind: 'delete', id })))
    b.run('undo')
    const items = Object.values(b.state.elements)
    const [from, to] = [0, 300].map(x => items.find(el => el.type === 'rect' && el.x === x).id)
    assert.deepEqual(linkIds(items.find(el => el.type === 'arrow')), [from, to])
  }
})

test('도형만 되살리면 남은 화살표는 끊긴 채로 두고, 없는 도형과의 연결은 되살리지 않는다', () => {
  const b = liveBoard()
  b.edit([shapeAt('a', 0), shapeAt('b', 300), arrowBetween('a', 'b')])
  b.edit([{ kind: 'delete', id: '1' }])
  b.run('undo')
  assert.deepEqual(linkIds(b.all('arrow')[0]), [null, '2'])

  // 화살표를 지운 뒤 도형 하나가 없어졌으면, 되살린 화살표는 그쪽 연결 없이 생긴다
  const c = liveBoard()
  c.edit([shapeAt('a', 0), shapeAt('b', 300), arrowBetween('a', 'b')])
  c.edit([{ kind: 'delete', id: '3' }])
  applyOp(c.server, { kind: 'delete', id: '1' }) // 다른 참여자
  c.run('undo')
  assert.deepEqual(linkIds(c.all('arrow')[0]), [null, '2'])
})

test('연결을 끊은 수정을 되돌릴 때도 되살아난 도형의 새 번호를 쓴다', () => {
  const b = liveBoard()
  b.edit([shapeAt('a', 0), shapeAt('b', 300), arrowBetween('a', 'b')])
  b.edit([{ kind: 'update', id: '3', changes: { startLink: null } }])
  b.edit([{ kind: 'delete', id: '1' }])
  b.run('undo') // 도형이 새 번호로 되살아난다
  b.run('undo') // 끊었던 연결을 다시 붙인다
  const from = b.all('rect').find(el => el.x === 0).id
  assert.notEqual(from, '1')
  assert.deepEqual(linkIds(b.all('arrow')[0]), [from, '2'])
  b.run('redo')
  assert.deepEqual(linkIds(b.all('arrow')[0]), [null, '2'])
})

test('서버 번호로 지운 요소를 되살린 뒤에도 임시 ID로 남은 만들기 기록을 되돌린다', () => {
  const b = liveBoard()
  b.edit([shapeAt('a', 0)])
  b.edit([{ kind: 'delete', id: '1' }])
  b.run('undo')
  assert.equal(b.all('rect').length, 1)
  assert.deepEqual(b.run('undo').skipped, [])
  assert.equal(b.all('rect').length, 0)
})

test('함께 되살린 도형과 화살표는 새 도형에 붙고, 각자 바로 앞 원본을 출처로 보낸다', () => {
  const b = liveBoard()
  b.edit([shapeAt('a', 0), shapeAt('b', 300), arrowBetween('a', 'b')])
  const sources = () => b.server.order.map(id => String(id)).sort()
  for (const direction of ['undo', 'redo', 'undo', 'redo']) {
    const before = sources()
    const { ops } = b.run(direction)
    if (direction === 'undo') {
      b.previous = before
      continue
    }
    const from = ops.map(op => String(b.resolve(op.restoredFrom.elementId))).sort()
    assert.deepEqual(from, b.previous)
    const rects = b.all('rect').map(el => el.id).sort()
    assert.deepEqual(linkIds(b.all('arrow')[0]).sort(), rects)
  }
})
