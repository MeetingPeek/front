import test from 'node:test'
import assert from 'node:assert/strict'
import { detachChanges, followLinks, moveChanges } from '../src/canvas/links.js'
import { arrowFromPoints } from '../src/canvas/ops.js'
import { createOutbox } from '../src/canvas/outbox.js'
import { inverseOf, stepFor } from '../src/canvas/undo.js'
import { boardAt } from '../src/replay/events.js'

const rect = (id, x, y) => ({ id, type: 'rect', x, y, width: 100, height: 60 })
const link = (elementId, x, y) => ({ elementId, x, y })
// 1의 오른쪽 가운데(100, 30)에서 2의 왼쪽 가운데(300, 30)로 가는 화살표
const arrow = { ...arrowFromPoints('9', [100, 30], [300, 30]), startLink: link(1, 1, 0.5), endLink: link(2, 0, 0.5) }
const ends = el => [el.points[0], el.points.at(-1)].map(([x, y]) => [el.x + x, el.y + y])
const find = (list, id) => followLinks(list).find(el => el.id === id)

test('붙은 도형을 옮기거나 크기를 바꾸면 화살표 끝이 따라간다', () => {
  assert.deepEqual(ends(find([rect('1', 0, 0), rect('2', 300, 200), arrow], '9')), [[100, 30], [300, 230]])
  assert.deepEqual(ends(find([{ ...rect('1', 0, 0), width: 150 }, rect('2', 300, 0), arrow], '9')), [[150, 30], [300, 30]])
})

test('붙은 도형이 없어졌으면 저장된 마지막 위치를 쓴다', () => {
  assert.deepEqual(ends(find([rect('1', 0, 50), arrow], '9')), [[100, 80], [300, 30]])
})

test('화살표만 옮기면 연결을 끊고, 도형과 함께 옮기면 연결을 남긴다', () => {
  const alone = moveChanges(arrow, ['9'], 10, 20)
  assert.deepEqual([alone.x, alone.y, alone.startLink, alone.endLink], [110, 50, null, null])
  const together = moveChanges(arrow, ['9', '1'], 10, 20)
  assert.deepEqual(['startLink' in together, together.endLink], [false, null])
  assert.deepEqual(moveChanges(rect('1', 5, 5), ['1'], 10, 20), { x: 15, y: 25 })
})

test('도형을 지우면 화살표는 그 자리에 남고 그쪽 연결만 끊긴다', () => {
  const board = followLinks([rect('1', 0, 0), rect('2', 300, 200), arrow])
  const [{ id, changes }] = detachChanges(board, ['2'])
  assert.deepEqual([id, changes.endLink, 'startLink' in changes], ['9', null, false])
  const after = find([rect('1', 0, 0), { ...arrow, ...changes }], '9')
  assert.deepEqual(ends(after), [[100, 30], [300, 230]])
  assert.deepEqual(detachChanges(board, ['2', '9']), []) // 화살표도 같이 지우면 할 일이 없다
})

function box() {
  const sent = []
  let n = 0
  const outbox = createOutbox({ send: body => sent.push(body), newOpId: () => 'op' + ++n })
  outbox.setConnected(true)
  return { outbox, sent }
}
const draft = (id, props = {}) => ({ kind: 'create', element: { ...arrowFromPoints(id, [0, 0], [50, 50]), ...props } })

test('저장 중인 도형에 붙인 화살표는 도형의 서버 번호를 받은 뒤 보낸다', () => {
  const { outbox, sent } = box()
  outbox.push({ kind: 'create', element: rect('tmp', 0, 0) })
  outbox.push(draft('a', { startLink: link('tmp', 1, 0.5), endLink: null }))
  assert.equal(sent.length, 1)
  outbox.ack({ clientOperationId: 'op1', event: { seq: 1, el: 77 } })
  assert.deepEqual(sent[1].data.startLink, link(77, 1, 0.5))
  assert.equal('endLink' in sent[1].data, false)
})

test('기다리는 수정이 있으면 같은 화살표의 뒤 수정도 순서를 지켜 기다린다', () => {
  const { outbox, sent } = box()
  outbox.push({ kind: 'create', element: rect('tmp', 0, 0) })
  outbox.push({ kind: 'update', id: '9', changes: { endLink: link('tmp', 0, 0.5) } })
  outbox.push({ kind: 'update', id: '9', changes: { endLink: null } })
  assert.equal(sent.length, 1)
  outbox.ack({ clientOperationId: 'op1', event: { seq: 1, el: 77 } })
  assert.deepEqual(sent.slice(1).map(b => b.data.endLink), [link(77, 0, 0.5), null])
})

test('붙은 도형의 생성이 실패하면 화살표는 연결 없이 보낸다', () => {
  const { outbox, sent } = box()
  outbox.push({ kind: 'create', element: rect('tmp', 0, 0) })
  outbox.push(draft('a', { startLink: link('tmp', 1, 0.5) }))
  outbox.ack({ clientOperationId: 'op1', error: { code: 'INVALID_REQUEST' } })
  assert.deepEqual([sent.length, 'startLink' in sent[1].data], [2, false])
})

test('되돌리기: 서버를 거쳐 키 순서와 임시 ID가 바뀌어도 내 연결로 본다', () => {
  const before = { ...arrow, endLink: null }
  const step = stepFor({ kind: 'update', id: '9', changes: { endLink: link('tmp', 0, 0.5) } }, before)
  const now = { ...arrow, endLink: { x: 0, y: 0.5, elementId: 77 } }
  assert.deepEqual(inverseOf(step, () => now).op.changes, { endLink: null })
  assert.equal(inverseOf(step, () => ({ ...now, endLink: link(77, 1, 0.5) })).skipped, 'changed')
})

test('복기: 도형만 옮긴 기록이어도 화살표는 그 시점의 도형 위치를 따라간다', () => {
  const { x, y, width, height, points, startLink, endLink } = arrow
  const create = (seq, el, type, data) => ({ seq, el, type: 'ELEMENT_CREATE', payload: { type, version: 0, data } })
  const events = [
    create(1, 1, 'RECT', { x: 0, y: 0, width: 100, height: 60 }),
    create(2, 2, 'DIAMOND', { x: 300, y: 0, width: 100, height: 60 }),
    create(3, 9, 'ARROW', { x, y, width, height, points, startLink, endLink }),
    { seq: 4, el: 2, type: 'ELEMENT_UPDATE', payload: { data: { x: 400, y: 100 }, version: 1 } },
  ]
  const at = seq => ends(find(boardAt(events, seq).list, '9'))
  assert.deepEqual(at(3), [[100, 30], [300, 30]])
  assert.deepEqual(at(4), [[100, 30], [400, 130]])
})
