import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useCanvasStore } from '../src/canvas/store.js'
import { createCanvasSync } from '../src/canvas/sync.js'
import { createOutbox } from '../src/canvas/outbox.js'
import { CHUNK_SIZE, createPresence, createStrokeSender } from '../src/canvas/presence.js'
import { limitPoints } from '../src/canvas/ops.js'

// back docs/canvas.md "실시간 연동" 형식의 가짜 서버. 받은 편집에 순번을 매겨 확정 이벤트를 만든다.
function fakeServer() {
  let seq = 0
  let nextId = 100
  const log = []
  const elements = new Map()
  return {
    log,
    accept(body, who = 5) {
      if (body.type === 'ELEMENT_CREATE') {
        const el = nextId++
        elements.set(el, true)
        const event = { seq: ++seq, type: body.type, who, el, payload: { type: body.elementType, version: 0, data: body.data, clientOperationId: body.clientOperationId } }
        log.push(event)
        return { meetingId: 7, clientOperationId: body.clientOperationId, event, error: null }
      }
      if (!elements.has(body.elementId)) {
        return { meetingId: 7, clientOperationId: body.clientOperationId, event: null, error: { code: 'ERR_ELEMENT_DELETED', message: '삭제된 요소입니다.' } }
      }
      if (body.type === 'ELEMENT_DELETE') elements.delete(body.elementId)
      const payload = body.type === 'ELEMENT_UPDATE' ? { data: body.data, version: 1, before: {} } : { before: {} }
      const event = { seq: ++seq, type: body.type, who, el: body.elementId, payload: { ...payload, clientOperationId: body.clientOperationId } }
      log.push(event)
      return { meetingId: 7, clientOperationId: body.clientOperationId, event, error: null }
    },
    // 다른 사람의 편집
    other(event) {
      if (event.type === 'ELEMENT_CREATE') elements.set(event.el, true)
      if (event.type === 'ELEMENT_DELETE') elements.delete(event.el)
      const full = { ...event, seq: ++seq }
      log.push(full)
      return full
    },
    loadCanvas: async () => ({ elements: [], lastAppliedSeq: 0 }),
    loadEvents: async after => ({ items: log.filter(e => e.seq > after), nextAfter: seq, hasMore: false }),
  }
}

function setup() {
  setActivePinia(createPinia())
  const store = useCanvasStore()
  const server = fakeServer()
  const sent = []
  let n = 0
  const outbox = createOutbox({ send: body => sent.push(body), newOpId: () => 'op' + ++n })
  const sync = createCanvasSync({ store, loadCanvas: server.loadCanvas, loadEvents: server.loadEvents })
  const view = () => outbox.layer({ elements: store.elements, order: store.order })
  return { store, server, sent, outbox, sync, view }
}

const memo = (id, extra = {}) => ({ kind: 'create', element: { id, type: 'memo', x: 10, y: 20, width: 176, height: 156, text: '안건', ...extra } })

test('새 요소는 대문자 종류와 속성만 보내고, 확정 전에도 임시 ID로 화면에 보인다', async () => {
  const { sent, outbox, sync, view } = setup()
  await sync.start()
  outbox.setConnected(true)
  outbox.push(memo('tmp-a'))
  assert.deepEqual(sent, [{
    type: 'ELEMENT_CREATE', clientOperationId: 'op1', elementType: 'MEMO',
    data: { x: 10, y: 20, width: 176, height: 156, text: '안건' },
  }])
  assert.equal(view().elements['tmp-a'].text, '안건')
})

test('생성 확인 전의 수정은 기다렸다가 서버 ID로 보내고, 반영되면 겹쳐 그리기를 멈춘다', async () => {
  const { store, server, sent, outbox, sync, view } = setup()
  await sync.start()
  outbox.setConnected(true)
  outbox.push(memo('tmp-a'))
  outbox.push({ kind: 'update', id: 'tmp-a', changes: { x: 300 } })
  assert.equal(sent.length, 1, '생성 확인 전에는 수정을 보내지 않는다')
  assert.equal(view().elements['tmp-a'].x, 300, '화면에는 바로 보인다')

  const created = server.accept(sent[0])
  outbox.ack(created)
  assert.equal(outbox.resolveId('tmp-a'), '100')
  assert.deepEqual(sent[1], { type: 'ELEMENT_UPDATE', clientOperationId: 'op2', elementId: 100, data: { x: 300 } })

  // 확인 응답의 이벤트와 같은 이벤트의 방송이 둘 다 와도 한 번만 적용된다.
  await sync.receive(created.event)
  await sync.receive(created.event)
  outbox.settle(sync.lastSeq)
  assert.equal(outbox.size, 1)
  assert.equal(view().elements['100'].x, 300, '수정은 아직 확정 전이라 겹쳐 보인다')
  assert.equal(store.elements['100'].x, 10)

  const updated = server.accept(sent[1])
  outbox.ack(updated)
  await sync.receive(updated.event)
  outbox.settle(sync.lastSeq)
  assert.equal(outbox.size, 0)
  assert.equal(store.elements['100'].x, 300)
  assert.deepEqual(Object.keys(view().elements), ['100'])
})

test('본문 수정과 삭제는 본 버전을 보내고, 충돌하면 서버 상태로 돌아간다', async () => {
  const { server, sent, outbox, sync, view } = setup()
  await sync.start()
  outbox.setConnected(true)
  outbox.push(memo('tmp-a'))
  outbox.push({ kind: 'update', id: 'tmp-a', changes: { text: '내 수정' }, baseVersion: 0 })
  assert.equal(outbox.hasPendingUpdate('tmp-a'), true)
  assert.equal(sent.length, 1)

  const created = server.accept(sent[0])
  outbox.ack(created)
  await sync.receive(created.event)
  outbox.settle(sync.lastSeq)
  assert.equal(sent[1].baseVersion, 0)
  assert.equal(outbox.hasPendingUpdate('100'), true)
  outbox.setConnected(false)
  outbox.setConnected(true)
  assert.deepEqual(sent[2], sent[1], '재연결해도 최초 버전을 다시 보낸다')

  await sync.receive(server.other({
    type: 'ELEMENT_UPDATE', who: 8, el: 100, payload: { data: { text: '다른 사람 수정' }, version: 1 },
  }))
  const error = { code: 'ERR_ELEMENT_VERSION_CONFLICT' }
  const result = outbox.ack({ clientOperationId: sent[1].clientOperationId, error })
  assert.equal(result.dropped[0].op.changes.text, '내 수정')
  assert.equal(outbox.hasPendingUpdate('100'), false)
  assert.equal(view().elements['100'].text, '다른 사람 수정')

  outbox.push({ kind: 'delete', id: '100', baseVersion: view().elements['100'].version })
  assert.equal(sent[3].baseVersion, 1)
  assert.equal(view().elements['100'], undefined)
  outbox.ack({ clientOperationId: sent[3].clientOperationId, error })
  assert.equal(view().elements['100'].text, '다른 사람 수정')
})

test('다른 사람이 지운 요소를 고치면 실패 응답으로 내 편집을 빼서 화면이 서버 상태로 돌아간다', async () => {
  const { store, server, sent, outbox, sync, view } = setup()
  await sync.start()
  outbox.setConnected(true)
  await sync.receive(server.other({ type: 'ELEMENT_CREATE', who: 8, el: 50, payload: { type: 'RECT', version: 0, data: { x: 0, y: 0, width: 10, height: 10 } } }))
  outbox.push({ kind: 'update', id: '50', changes: { x: 40 } })
  await sync.receive(server.other({ type: 'ELEMENT_DELETE', who: 8, el: 50, payload: { before: {} } }))
  assert.equal(view().elements['50'], undefined, '지워진 요소의 수정은 그리지 않는다')

  const result = outbox.ack(server.accept(sent[0]))
  assert.equal(result.error.code, 'ERR_ELEMENT_DELETED')
  assert.equal(outbox.size, 0)
  assert.deepEqual(store.order, [])
})

test('함께 고른 화살표의 삭제 응답을 받은 뒤 도형 삭제를 보내고, 만들기 되돌리기를 구분한다', () => {
  const { sent, outbox } = setup()
  outbox.setConnected(true)
  outbox.push({ kind: 'delete', id: '100', baseVersion: 0, deletesArrow: true })
  outbox.push({ kind: 'delete', id: '101', baseVersion: 2, undoCreate: true })
  assert.deepEqual(sent, [
    { type: 'ELEMENT_DELETE', clientOperationId: 'op1', elementId: 100, baseVersion: 0 },
  ])
  assert.equal(outbox.hasPendingDelete, true)

  outbox.ack({ clientOperationId: 'op1', event: { seq: 1 } })
  assert.deepEqual(sent[1], {
    type: 'ELEMENT_DELETE', clientOperationId: 'op2', elementId: 101, baseVersion: 2, undoCreate: true,
  })
  const error = { code: 'ERR_ELEMENT_CREATION_CHANGED' }
  outbox.ack({ clientOperationId: 'op2', error })
  assert.equal(outbox.hasPendingDelete, true)
  outbox.settle(1)
  assert.equal(outbox.hasPendingDelete, false)
})

test('되살린 요소는 출처를 서버 번호로 보내고, 일반 생성에는 출처가 없다', () => {
  const { server, sent, outbox } = setup()
  outbox.setConnected(true)
  outbox.push(memo('tmp-1'))
  const created = server.accept(sent[0])
  outbox.ack(created)
  outbox.push({ ...memo('tmp-2'), restoredFrom: { elementId: 'tmp-1' } })
  outbox.push({ ...memo('tmp-3'), restoredFrom: { elementId: '31', seq: 40 } })
  outbox.push({ ...memo('tmp-4'), restoredFrom: { elementId: 'unsaved' } })
  assert.equal('restoredFrom' in sent[0], false)
  assert.deepEqual(sent[1].restoredFrom, { elementId: created.event.el })
  assert.deepEqual(sent[2].restoredFrom, { elementId: 31, seq: 40 })
  assert.equal('restoredFrom' in sent[3], false)
  assert.equal('restoredFrom' in sent[1].data, false)
})

test('생성이 실패하면 그 요소에 딸린 확정 전 편집도 함께 뺀다', () => {
  const { sent, outbox, view } = setup()
  outbox.setConnected(true)
  outbox.push(memo('tmp-a'))
  outbox.push({ kind: 'delete', id: 'tmp-a' })
  const result = outbox.ack({ meetingId: 7, clientOperationId: 'op1', event: null, error: { code: 'INVALID_REQUEST', message: '캔버스 작업 값을 확인해 주세요.' } })
  assert.equal(result.dropped.length, 2)
  assert.equal(outbox.size, 0)
  assert.equal(sent.length, 1)
  assert.deepEqual(view().order, [])
})

test('연결 전에는 모아 두고, 끊겼다 다시 연결되면 확인 못 받은 편집을 같은 키와 본문으로 다시 보낸다 (F-019)', () => {
  const { sent, outbox } = setup()
  outbox.push(memo('tmp-a'))
  assert.equal(sent.length, 0)
  outbox.setConnected(true)
  assert.equal(sent.length, 1)
  outbox.setConnected(false)
  outbox.setConnected(true)
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[1], sent[0])
})

test('미리보기: 내 것은 무시하고, 묶음이 늦게 와도 순서대로 잇고, 저장되거나 취소되면 지운다', () => {
  let now = 0
  const presence = createPresence({ me: 5, now: () => now })
  assert.equal(presence.handle({ who: 5, type: 'CURSOR', points: [[1, 1]] }), false)

  presence.handle({ who: 8, type: 'CURSOR', points: [[100, 80]] })
  presence.handle({ who: 8, type: 'STROKE_PREVIEW', strokeId: 'p1', chunk: 1, points: [[3, 3], [4, 4]] })
  presence.handle({ who: 8, type: 'STROKE_PREVIEW', strokeId: 'p1', chunk: 0, points: [[1, 1], [2, 2]] })
  assert.deepEqual(presence.strokes().map(s => s.points), [[[1, 1], [2, 2], [3, 3], [4, 4]]])
  assert.deepEqual(presence.cursors().map(c => [c.who, c.x, c.y]), [[8, 2, 2]])

  // 다른 사람이 같은 키를 써도 지우지 않는다. 같은 사람의 확정 이벤트만 지운다.
  assert.equal(presence.confirmed({ type: 'ELEMENT_CREATE', who: 9, payload: { clientOperationId: 'p1' } }), false)
  assert.equal(presence.confirmed({ type: 'ELEMENT_CREATE', who: 8, payload: { clientOperationId: 'p1' } }), true)
  assert.equal(presence.strokes().length, 0)

  presence.handle({ who: 8, type: 'STROKE_PREVIEW', strokeId: 'p2', chunk: 0, points: [[1, 1]] })
  presence.handle({ who: 8, type: 'STROKE_CANCEL', strokeId: 'p2' })
  assert.equal(presence.strokes().length, 0)

  // 연결이 끊긴 사람의 커서와 선은 시간이 지나면 사라진다.
  presence.handle({ who: 9, type: 'STROKE_PREVIEW', strokeId: 'p3', chunk: 0, points: [[1, 1]] })
  now = 6000
  assert.equal(presence.prune(), true)
  assert.equal(presence.cursors().length, 0)
  assert.equal(presence.strokes().length, 1)
  now = 11000
  presence.prune()
  assert.equal(presence.strokes().length, 0)
})

test('펜 미리보기는 64점마다 또는 flush 때 번호를 붙여 보낸다', () => {
  const sent = []
  const sender = createStrokeSender({ send: b => sent.push(b), strokeId: 's1' })
  for (let i = 0; i < CHUNK_SIZE + 3; i++) sender.add([i, i])
  assert.equal(sent.length, 1)
  assert.equal(sent[0].points.length, CHUNK_SIZE)
  sender.flush()
  sender.flush()
  assert.deepEqual(sent.map(b => [b.type, b.chunk, b.points.length]), [['STROKE_PREVIEW', 0, 64], ['STROKE_PREVIEW', 1, 3]])
  sender.cancel()
  assert.deepEqual(sent.at(-1), { type: 'STROKE_CANCEL', strokeId: 's1' })
})

test('펜 획이 2,000점을 넘으면 처음과 끝을 남기고 고르게 줄인다', () => {
  const points = Array.from({ length: 5001 }, (_, i) => [i, 0])
  const limited = limitPoints(points)
  assert.equal(limited.length, 2000)
  assert.deepEqual(limited[0], [0, 0])
  assert.deepEqual(limited.at(-1), [5000, 0])
  assert.equal(limitPoints(points.slice(0, 10)).length, 10)
})
