import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useCanvasStore } from '../src/canvas/store.js'
import { createCanvasSync } from '../src/canvas/sync.js'

// back docs/meeting-events.md 예시와 같은 형식의 회의 기록
const at = m => `2026-12-20T09:0${m}:00Z`
const LOG = [
  { seq: 1, type: 'ELEMENT_CREATE', who: 5, el: 31, payload: { type: 'MEMO', version: 0, data: { x: 10, text: '가입 화면' } }, at: at(0) },
  { seq: 2, type: 'CHAT', who: 8, el: null, payload: { messageId: 101, content: '오른쪽으로 옮길까요?' }, at: at(1) },
  { seq: 3, type: 'ELEMENT_UPDATE', who: 5, el: 31, payload: { data: { x: 50 }, version: 1, before: {} }, at: at(2) },
  { seq: 4, type: 'ELEMENT_CREATE', who: 8, el: 32, payload: { type: 'RECT', version: 0, data: { x: 0, y: 0, width: 10, height: 10 } }, at: at(3) },
  { seq: 5, type: 'ELEMENT_DELETE', who: 8, el: 32, payload: { before: {} }, at: at(4) },
  { seq: 6, type: 'CHAT', who: 5, el: null, payload: { messageId: 102, content: '확정할게요' }, at: at(5) },
  { seq: 7, type: 'ELEMENT_UPDATE', who: 5, el: 31, payload: { data: { text: '가입 화면 확정' }, version: 2, before: {} }, at: at(6) },
]
// 3번까지 반영된 현재 보드 (docs/canvas.md 형식)
const SNAPSHOT_3 = { elements: [{ elementId: 31, type: 'MEMO', data: { x: 50, text: '가입 화면' }, version: 1 }], lastAppliedSeq: 3 }

// 가짜 서버. 이벤트 조회는 한 번에 2개씩 줘서 페이지 이어 받기도 확인한다.
function fakeServer({ snapshot = SNAPSHOT_3, log = LOG, pageSize = 2 } = {}) {
  const calls = { canvas: 0, events: [] }
  return {
    calls,
    loadCanvas: async () => {
      calls.canvas += 1
      return structuredClone(snapshot)
    },
    loadEvents: async after => {
      calls.events.push(after)
      const rest = log.filter(e => e.seq > after)
      const items = structuredClone(rest.slice(0, pageSize))
      return { items, nextAfter: items.at(-1)?.seq ?? after, hasMore: rest.length > pageSize }
    },
  }
}

function setup(options) {
  setActivePinia(createPinia())
  const store = useCanvasStore()
  const server = fakeServer(options)
  const errors = []
  const sync = createCanvasSync({ store, loadCanvas: server.loadCanvas, loadEvents: server.loadEvents, onError: e => errors.push(e) })
  return { store, server, sync, errors }
}

test('회의를 열면 현재 보드를 채우고 lastAppliedSeq를 기준으로 삼는다', async () => {
  const { store, sync } = setup()
  await sync.start()
  assert.equal(sync.status, 'live')
  assert.equal(sync.lastSeq, 3)
  assert.deepEqual(store.order, ['31'])
  assert.equal(store.elements['31'].x, 50)
  assert.equal(store.elements['31'].version, 1)
  assert.equal(store.elements['31'].fill, 'yellow') // 빠진 속성은 기본값
})

test('불러오는 동안 온 이벤트는 모아 두었다가, 기준 이하는 버리고 다음 순번부터 적용한다', async () => {
  const { store, server, sync } = setup()
  const started = sync.start()
  await sync.receive(LOG[2]) // 3: 이미 보드에 반영된 것
  await sync.receive(LOG[3]) // 4
  await started
  assert.equal(sync.lastSeq, 4)
  assert.deepEqual(store.order, ['31', '32'])
  assert.equal(store.elements['31'].version, 1) // 3번을 두 번 적용하지 않음
  assert.deepEqual(server.calls.events, [])
})

test('순서대로 오면 바로 적용하고, 채팅은 보드를 바꾸지 않고 순번만 전진한다', async () => {
  const { store, server, sync } = setup()
  await sync.start()
  for (const e of LOG.slice(3)) await sync.receive(e)
  assert.equal(sync.lastSeq, 7)
  assert.deepEqual(store.order, ['31'])
  assert.equal(store.elements['31'].text, '가입 화면 확정')
  assert.equal(store.elements['31'].version, 2) // 서버 version과 같다
  assert.deepEqual(server.calls.events, [])
})

test('같은 이벤트가 두 번 오면 한 번만 적용한다', async () => {
  const { store, sync } = setup()
  await sync.start()
  await sync.receive(LOG[3])
  await sync.receive(LOG[3])
  assert.equal(sync.lastSeq, 4)
  assert.deepEqual(store.order, ['31', '32'])
})

test('순번이 비면 기준 이후를 조회해 채운다 (페이지를 이어 받음)', async () => {
  const { store, server, sync } = setup()
  await sync.start()
  await sync.receive(LOG[6]) // 7만 먼저 옴. 4~6이 빔
  assert.equal(sync.lastSeq, 7)
  assert.deepEqual(server.calls.events, [3, 5]) // 4,5 → 6,7
  assert.equal(store.elements['32'], undefined) // 4에서 만들고 5에서 지움
  assert.equal(store.elements['31'].text, '가입 화면 확정')
  assert.equal(sync.pendingCount, 0)
  await sync.receive(LOG[4]) // 늦게 온 5는 무시
  assert.equal(sync.lastSeq, 7)
})

test('재접속하면 마지막 순번 이후의 놓친 이벤트를 받아 반영한다 (F-019)', async () => {
  const { store, server, sync } = setup()
  await sync.start()
  await sync.reconnect()
  assert.deepEqual(server.calls.events, [3, 5])
  assert.equal(sync.lastSeq, 7)
  assert.equal(store.elements['31'].text, '가입 화면 확정')
})

test('적용할 수 없는 이벤트를 받으면 알리고 보드를 처음부터 다시 불러온다', async () => {
  const { store, server, sync, errors } = setup()
  await sync.start()
  await sync.receive({ seq: 4, type: 'ELEMENT_UPDATE', who: 5, el: 99, payload: { data: { x: 1 } }, at: at(9) })
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /없는 요소 99/)
  assert.equal(server.calls.canvas, 2)
  assert.equal(sync.lastSeq, 3)
  assert.deepEqual(store.order, ['31'])
})

test('서버에도 없는 순번을 기다리면 처음부터 다시 맞춘다', async () => {
  const { server, sync, errors } = setup()
  await sync.start()
  await sync.receive({ ...LOG[6], seq: 20 }) // 서버 기록은 7까지
  assert.equal(errors[0].code, 'SYNC_GAP')
  assert.equal(server.calls.canvas, 2)
  assert.equal(sync.pendingCount, 0)
})

test('멈춘 뒤에 늦게 도착한 응답과 이벤트는 무시한다', async () => {
  const { store, sync } = setup()
  const started = sync.start()
  sync.stop()
  await started
  await sync.receive(LOG[3])
  assert.equal(sync.status, 'stopped')
  assert.deepEqual(store.order, [])
})

test('처음 불러오기가 실패하면 알리고 오류를 던진다', async () => {
  setActivePinia(createPinia())
  const errors = []
  const sync = createCanvasSync({
    store: useCanvasStore(),
    loadCanvas: async () => { throw Object.assign(new Error('접근 권한이 없습니다.'), { status: 403 }) },
    loadEvents: async () => ({ items: [], hasMore: false }),
    onError: e => errors.push(e),
  })
  await assert.rejects(sync.start(), /접근 권한/)
  assert.equal(errors.length, 1)
  assert.equal(sync.status, 'idle')
})
