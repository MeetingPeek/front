import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useCanvasStore } from '../src/canvas/store.js'
import { arrowFromPoints, fromRow, strokeFromPoints, toRow } from '../src/canvas/ops.js'
import { MIN_SIZE, handlesFor, resizeChanges } from '../src/canvas/geometry.js'
import { toOp } from '../src/canvas/events.js'
import { createOutbox } from '../src/canvas/outbox.js'
import { inverseOf, stepFor } from '../src/canvas/undo.js'
import { editorTracks, moveTableTrack, tableChanges, trackSizes } from '../src/canvas/tableLayout.js'

function freshStore() {
  setActivePinia(createPinia())
  return useCanvasStore()
}

test('표는 요소 생성, 셀 수정, 복기와 동기화에 같은 행렬을 사용한다', () => {
  const store = freshStore()
  const initial = [['안건', '담당자'], ['배포', '현준']]
  store.apply(toOp({ type: 'ELEMENT_CREATE', el: 5, payload: { type: 'TABLE', data: { cells: initial } } }))
  initial[1][1] = '변경'
  assert.equal(store.elements['5'].cells[1][1], '현준')
  assert.throws(() => store.apply({ kind: 'update', id: '5', changes: { cells: [['안건'], ['배포', '현준']] } }))
  assert.equal(store.elements['5'].version, 0)

  const updated = [['안건', '담당자'], ['배포', '성민'], ['검증', '현준']]
  const op = { kind: 'update', id: '5', baseVersion: 0, changes: { cells: updated } }
  const step = stepFor(op, store.elements['5'])
  const sent = []
  const outbox = createOutbox({ send: body => sent.push(body), newOpId: () => 'edit' })
  outbox.setConnected(true)
  outbox.push(op)
  assert.deepEqual(sent[0].data.cells, updated)
  assert.equal(sent[0].baseVersion, 0)
  store.apply(toOp({ type: 'ELEMENT_UPDATE', el: 5, payload: { data: { cells: updated } } }))
  const undo = inverseOf(step, id => store.elements[id]).op
  assert.equal(undo.baseVersion, 1)
  assert.equal(undo.changes.cells[1][1], '현준')
  assert.deepEqual(toRow(store.elements['5']).data.cells, updated)
})

test('행과 열을 옮기면 셀과 크기가 함께 이동하고 배율을 바꿔도 비율을 유지한다', () => {
  const table = {
    cells: [['제목', '담당'], ['배포', '현준'], ['검증', '성민']],
    columnWidths: [120, 80], rowHeights: [40, 50, 60], width: 200, height: 150,
  }
  const edit = { cells: table.cells.map(row => [...row]), ...editorTracks(table) }
  edit.columnWidths[0] += 40
  moveTableTrack(edit, 'column', 0, 1)
  moveTableTrack(edit, 'row', 1, 2)
  const changes = tableChanges(table, table, edit)
  assert.deepEqual(changes.cells, [['담당', '제목'], ['성민', '검증'], ['현준', '배포']])
  assert.deepEqual(changes.columnWidths, [80, 160])
  assert.deepEqual(changes.rowHeights, [40, 60, 50])
  assert.equal(changes.width, 240)
  assert.equal(changes.height, undefined)
  assert.deepEqual(trackSizes(changes.columnWidths, 2, 360), [120, 240])
  assert.deepEqual(trackSizes(undefined, 2, 200), [100, 100])
  const op = inverseOf(stepFor({ kind: 'update', id: 't', changes: { columnWidths: [80, 160] } }, table),
    () => ({ ...table, columnWidths: [80, 160], version: 1 })).op
  assert.equal(op.baseVersion, 1)
})

test('create는 기본값을 채워 요소를 만들고 version 0으로 시작한다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'm1', type: 'memo', x: 10, y: 20, text: '안녕' } })
  assert.deepEqual(store.elements.m1, {
    id: 'm1', type: 'memo', x: 10, y: 20, width: 0, height: 0, z: 0, text: '안녕',
    fontSize: 19, textAlign: 'center', textColor: 'ink', fill: 'yellow', version: 0,
  })
  assert.equal(store.list.length, 1)
})

test('F-011 요소 종류: 메모, 텍스트, 사각형, 원, 마름모, 화살표, 펜', () => {
  const store = freshStore()
  for (const type of ['memo', 'text', 'rect', 'ellipse', 'diamond', 'arrow', 'stroke']) {
    store.apply({ kind: 'create', element: { id: type, type } })
  }
  assert.deepEqual(store.list.map(el => el.type), ['memo', 'text', 'rect', 'ellipse', 'diamond', 'arrow', 'stroke'])
  // 종류마다 자기 속성만 갖는다.
  assert.equal(store.elements.rect.fill, 'white')
  assert.equal('text' in store.elements.rect, false)
  assert.equal('fill' in store.elements.text, false)
  assert.equal(store.elements.text.textAlign, 'left')
  assert.deepEqual(store.elements.arrow.points, [])
})

test('글자 색, 크기, 정렬과 배경색은 update op로 바꾼다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 't', type: 'text', text: '제목' } })
  store.apply({ kind: 'create', element: { id: 'r', type: 'rect' } })
  store.apply({ kind: 'update', id: 't', changes: { textColor: 'blue', fontSize: 32, textAlign: 'center' } })
  store.apply({ kind: 'update', id: 'r', changes: { fill: 'none' } })
  const t = store.elements.t
  assert.deepEqual([t.textColor, t.fontSize, t.textAlign, t.version], ['blue', 32, 'center', 1])
  assert.equal(store.elements.r.fill, 'none')
})

test('update는 지정한 속성만 바꾸고 version을 올린다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'r1', type: 'rect', x: 0, y: 0, width: 100, height: 50 } })
  store.apply({ kind: 'update', id: 'r1', changes: { x: 40, y: 30 } })
  store.apply({ kind: 'update', id: 'r1', changes: { width: 120 } })
  const r = store.elements.r1
  assert.deepEqual([r.x, r.y, r.width, r.height, r.version], [40, 30, 120, 50, 2])
})

test('delete는 요소를 지우고 남은 순서를 유지하며 지운 요소를 돌려준다', () => {
  const store = freshStore()
  for (const id of ['a', 'b', 'c']) store.apply({ kind: 'create', element: { id, type: 'rect' } })
  const removed = store.apply({ kind: 'delete', id: 'b' })
  assert.equal(removed.id, 'b')
  assert.deepEqual(store.list.map(el => el.id), ['a', 'c'])
})

test('서버 id가 숫자여도 만든 순서대로 그린다', () => {
  const store = freshStore()
  for (const id of [12, 3, 'temp-1', 7]) store.apply({ kind: 'create', element: { id, type: 'rect' } })
  assert.deepEqual(store.list.map(el => el.id), ['12', '3', 'temp-1', '7'])
  store.apply({ kind: 'update', id: 3, changes: { x: 5 } })
  store.apply({ kind: 'delete', id: 12 })
  assert.deepEqual(store.list.map(el => el.id), ['3', 'temp-1', '7'])
})

test('잘못된 op는 상태를 바꾸지 않고 오류를 낸다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'a', type: 'memo' } })
  const before = JSON.parse(JSON.stringify({ elements: store.elements, order: store.order }))
  const bad = [
    { kind: 'create', element: { id: 'a', type: 'memo' } },
    { kind: 'create', element: { id: 'x', type: 'triangle' } },
    { kind: 'create', element: { id: 'y', type: 'memo', fill: 'purple' } },
    { kind: 'create', element: { id: 'z', type: 'rect', text: '도형엔 글자 없음' } },
    { kind: 'create', element: { id: 'w', type: 'memo', version: -1 } },
    { kind: 'update', id: 'nope', changes: { x: 1 } },
    { kind: 'update', id: 'a', changes: { x: 1, type: 'rect' } },
    { kind: 'update', id: 'a', changes: { fill: 'purple' } },
    { kind: 'update', id: 'a', changes: { fontSize: 500 } },
    { kind: 'update', id: 'a', changes: { textAlign: 'justify' } },
    { kind: 'update', id: 'a', changes: { x: 1, points: [[0, 0]] } },
    { kind: 'delete', id: 'nope' },
    { kind: 'move', id: 'a' },
  ]
  for (const op of bad) assert.throws(() => store.apply(op))
  assert.deepEqual(JSON.parse(JSON.stringify({ elements: store.elements, order: store.order })), before)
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

test('화살표는 시작점과 끝점 방향을 그대로 기억한다', () => {
  const a = arrowFromPoints('a1', [300, 100], [100, 160])
  assert.deepEqual([a.x, a.y, a.width, a.height], [100, 100, 200, 60])
  assert.deepEqual(a.points, [[200, 0], [0, 60]])
})

test('DB 행(canvas_element)과 오가도 같은 요소가 된다', () => {
  const store = freshStore()
  store.apply({ kind: 'create', element: { id: 'm', type: 'memo', x: 1, y: 2, width: 3, height: 4, text: '메모', fill: 'pink' } })
  store.apply({ kind: 'create', element: arrowFromPoints('a', [0, 0], [10, 20]) })

  const memoRow = toRow(store.elements.m)
  assert.deepEqual(memoRow, {
    type: 'memo',
    data: { x: 1, y: 2, width: 3, height: 4, z: 0, text: '메모', fontSize: 19, textAlign: 'center', textColor: 'ink', fill: 'pink' },
    version: 0,
  })
  assert.equal('points' in toRow(store.elements.a).data, true)
  assert.equal('text' in toRow(store.elements.a).data, false)

  const back = freshStore()
  back.apply({ kind: 'create', element: fromRow({ element_id: 41, ...memoRow }) })
  assert.deepEqual({ ...back.elements['41'], id: 'm' }, store.elements.m)
})

test('모서리 손잡이로 크기를 바꾸면 반대쪽 모서리는 그대로다', () => {
  const rect = { id: 'r', type: 'rect', x: 100, y: 100, width: 200, height: 100 }
  assert.deepEqual(resizeChanges(rect, 'se', 50, 20), { x: 100, y: 100, width: 250, height: 120 })
  assert.deepEqual(resizeChanges(rect, 'nw', 30, -40), { x: 130, y: 60, width: 170, height: 140 })
  // 너무 작게 줄이면 최소 크기에서 멈춘다.
  assert.deepEqual(resizeChanges(rect, 'ne', -500, 500), { x: 100, y: 180, width: MIN_SIZE, height: MIN_SIZE })
})

test('펜 획은 크기와 함께 점도 비율대로 늘어난다', () => {
  const s = strokeFromPoints('s', [[0, 0], [100, 50], [200, 0]])
  const changes = resizeChanges(s, 'se', 200, 50)
  assert.deepEqual(changes, { x: 0, y: 0, width: 400, height: 100, points: [[0, 0], [200, 100], [400, 0]] })
  // 수평선은 세로로 늘릴 기준이 없어 높이 0을 유지한다.
  const flat = strokeFromPoints('f', [[0, 10], [100, 10]])
  assert.equal(resizeChanges(flat, 'se', 0, 30).height, 0)
})

test('화살표는 끝점 손잡이로 방향과 길이를 바꾼다', () => {
  const a = arrowFromPoints('a', [100, 100], [300, 100])
  assert.deepEqual(handlesFor(a).map(h => [h.name, h.x, h.y]), [['start', 100, 100], ['end', 300, 100]])
  const changes = resizeChanges(a, 'end', -250, 80)
  assert.deepEqual(changes, { x: 50, y: 100, width: 50, height: 80, points: [[50, 0], [0, 80]] })
  // changes는 update op로 그대로 적용된다.
  const store = freshStore()
  store.apply({ kind: 'create', element: a })
  store.apply({ kind: 'update', id: 'a', changes })
  assert.deepEqual(handlesFor(store.elements.a).map(h => [h.x, h.y]), [[100, 100], [50, 180]])
})

test('새 속성이 생기기 전에 저장된 행도 기본값으로 채워 읽는다', () => {
  const store = freshStore()
  // 글씨 크기, 정렬, 글자 색이 없던 시절의 메모 행
  const oldRow = { element_id: 5, type: 'memo', data: { x: 0, y: 0, width: 176, height: 156, text: '옛 메모', fill: 'blue' }, version: 3 }
  store.apply({ kind: 'create', element: fromRow(oldRow) })
  const m = store.elements['5']
  assert.deepEqual([m.fontSize, m.textAlign, m.textColor, m.fill, m.version], [19, 'center', 'ink', 'blue', 3])
})
