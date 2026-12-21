import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

const memory = new Map()
globalThis.sessionStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
}

const { useAuthStore } = await import('../src/auth/store.js')
const { useMeetingReplay, chatAt, parseSeq, replayErrorMessage, restoredElement, RESTORE_OFFSET } =
  await import('../src/replay/meetingReplay.js')

const at = m => `2026-12-20T09:${String(m).padStart(2, '0')}:00Z`
const memo = (x, text) => ({ type: 'MEMO', version: 0, data: { x, y: 40, width: 176, height: 156, text } })
// 1 메모 생성, 2 채팅, 3 메모 이동, 4 채팅, 5 메모 삭제
const EVENTS = [
  { seq: 1, type: 'ELEMENT_CREATE', who: 5, el: 31, payload: memo(10, '가입 화면'), at: at(0) },
  { seq: 2, type: 'CHAT', who: 8, el: null, payload: { messageId: 101, content: '오른쪽으로 옮길까요?' }, at: at(1) },
  { seq: 3, type: 'ELEMENT_UPDATE', who: 5, el: 31, payload: { data: { x: 50 }, version: 1 }, at: at(2) },
  { seq: 4, type: 'CHAT', who: 5, el: null, payload: { messageId: 102, content: '좋아요' }, at: at(3) },
  { seq: 5, type: 'ELEMENT_DELETE', who: 8, el: 31, payload: { before: {} }, at: at(4) },
]

// 서버 흉내: limit 2로 잘라 여러 페이지로 돌려준다. getAllEvents가 이어 받는지도 같이 본다.
let calls, server
function serve(state) {
  calls = []
  server = state
  globalThis.fetch = async url => {
    const u = new URL(url)
    calls.push(u.pathname + u.search)
    if (server.fail) return new Response(JSON.stringify(server.fail[1]), { status: server.fail[0] })
    const after = Number(u.searchParams.get('after') ?? 0)
    const rest = server.events.filter(e => e.seq > after)
    const items = rest.slice(0, 2)
    const body = { items, nextAfter: items.at(-1)?.seq ?? after, hasMore: rest.length > 2 }
    return new Response(JSON.stringify(body), { status: 200 })
  }
}

function replayFor(meetingId = 7) {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.setToken('jwt-1')
  auth.user = { userId: 5, loginId: 'jiho', nickname: '지호' }
  return useMeetingReplay(meetingId)
}

beforeEach(() => memory.clear())

test('복기를 열면 회의 이벤트를 모든 페이지 이어 받아 마지막 순번 보드에서 시작한다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open()
  assert.equal(replay.active, true)
  assert.equal(replay.total, 5)
  assert.equal(replay.pos, 5)
  assert.deepEqual(calls, [
    '/api/meetings/7/events?after=0',
    '/api/meetings/7/events?after=2',
    '/api/meetings/7/events?after=4',
  ])
  // 5번에서 메모가 지워져 보드는 비어 있다
  assert.deepEqual(replay.board.list, [])
})

test('채팅 순번으로 열면 그 시점까지만 적용한 보드를 보여 준다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(2)
  assert.equal(replay.pos, 2)
  assert.deepEqual(replay.board.list.map(el => [el.id, el.x]), [['31', 10]])
  replay.seek(4)
  assert.deepEqual(replay.board.list.map(el => [el.id, el.x]), [['31', 50]])
})

test('이미 받은 범위 안의 순번이면 다시 받지 않고 옮기기만 한다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(2)
  const before = calls.length
  await replay.open(4)
  assert.equal(calls.length, before)
  assert.equal(replay.pos, 4)
})

test('받은 것보다 새 순번이면(회의가 진행된 뒤) 처음부터 다시 받는다', async () => {
  serve({ events: EVENTS.slice(0, 3) })
  const replay = replayFor()
  await replay.open()
  assert.equal(replay.total, 3)
  server.events = EVENTS
  await replay.open(4)
  assert.equal(replay.total, 5)
  assert.equal(replay.pos, 4)
})

test('?seq가 마지막 순번보다 크면 마지막 순번으로 맞춘다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(99)
  assert.equal(replay.pos, 5)
})

test('타임라인 위치의 채팅을 강조한다: 그 순번이나 그 앞의 가장 가까운 채팅', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(1)
  assert.equal(replay.highlightSeq, null)
  replay.seek(3)
  assert.equal(replay.highlightSeq, 2)
  replay.seek(4)
  assert.equal(replay.highlightSeq, 4)
  replay.close()
  assert.equal(replay.highlightSeq, null)
})

test('이벤트가 하나도 없으면 빈 기록으로 열린다', async () => {
  serve({ events: [] })
  const replay = replayFor()
  await replay.open()
  assert.equal(replay.total, 0)
  assert.equal(replay.pos, 0)
  assert.equal(replay.error, null)
  assert.deepEqual(replay.board.list, [])
})

for (const [status, code, text] of [
  [401, 'UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.'],
  [403, 'FORBIDDEN', '이 회의 기록을 볼 권한이 없어요.'],
  [404, 'NOT_FOUND', '없는 회의예요.'],
]) {
  test(`${status} 오류면 기록을 비우고 안내 문구를 보여 준다`, async () => {
    serve({ events: [], fail: [status, { code, message: 'x' }] })
    const replay = replayFor()
    await replay.open(3)
    assert.equal(replay.active, true)
    assert.equal(replay.error.status, status)
    assert.equal(replay.errorMessage, text)
    assert.equal(replay.total, 0)
    assert.equal(replay.loading, false)
  })
}

test('순번이 빠진 기록이면 맞지 않는다고 알린다', async () => {
  serve({ events: [EVENTS[0], EVENTS[2]] })
  const replay = replayFor()
  await replay.open()
  assert.equal(replay.error.code, 'MISSING')
  assert.equal(replay.errorMessage, '회의 기록이 맞지 않아요. 다시 불러와 주세요.')
})

test('닫으면 실시간 보드로 돌아가고 복기 상태를 비운다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(2)
  replay.select('31')
  replay.close()
  assert.equal(replay.active, false)
  assert.equal(replay.total, 0)
  assert.equal(replay.selectedId, null)
})

test('닫은 뒤 늦게 도착한 응답은 복기를 다시 채우지 않는다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  const opening = replay.open()
  replay.close()
  await opening
  assert.equal(replay.active, false)
  assert.equal(replay.total, 0)
})

test('그 시점 보드에 있는 요소만 고를 수 있고, 사라지는 시점으로 옮기면 선택이 풀린다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(3)
  replay.select('99')
  assert.equal(replay.selected, null)
  replay.select('31')
  assert.equal(replay.selected.text, '가입 화면')
  assert.equal(replay.selected.x, 50)
  replay.seek(5)
  assert.equal(replay.selectedId, null)
})

test('과거 요소를 가져올 때는 새 ID로 만들고, 현재 보드에 아직 있으면 비켜 놓는다', () => {
  const el = { id: '31', type: 'memo', version: 3, x: 50, y: 40, width: 176, height: 156, text: '가입 화면', fill: 'yellow' }
  const fresh = restoredElement(el, { newId: () => 'new-1' })
  assert.deepEqual(fresh, { type: 'memo', x: 50, y: 40, width: 176, height: 156, text: '가입 화면', fill: 'yellow', id: 'new-1' })
  const moved = restoredElement(el, { newId: () => 'new-2', exists: true })
  assert.equal(moved.x, 50 + RESTORE_OFFSET)
  assert.equal(moved.y, 40 + RESTORE_OFFSET)
  assert.equal(el.x, 50) // 과거 요소는 건드리지 않는다
})

test('?seq 값은 양의 정수만 받는다', () => {
  assert.equal(parseSeq('12'), 12)
  assert.equal(parseSeq(['3', '4']), 3)
  for (const bad of [undefined, null, '', '0', '-1', '1.5', 'abc', '12abc']) assert.equal(parseSeq(bad), null, String(bad))
})

test('채팅 강조 위치와 오류 문구', () => {
  assert.equal(chatAt(EVENTS, 0), null)
  assert.equal(chatAt(EVENTS, 5), 4)
  assert.equal(replayErrorMessage({ code: 'NETWORK_ERROR' }), '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(replayErrorMessage({ status: 500 }), '회의 기록을 불러오지 못했어요.')
})
