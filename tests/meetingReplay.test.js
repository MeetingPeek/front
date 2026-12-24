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
const { useMeetingReplay, chatAt, describer, historyOf, parseSeq, replayErrorMessage, restoredElement, RESTORE_OFFSET } =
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
const SIXTH = { seq: 6, type: 'CHAT', who: 8, el: null, payload: { messageId: 103, content: '끝' }, at: at(5) }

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
    return new Response(JSON.stringify({ items, nextAfter: items.at(-1)?.seq ?? after, hasMore: rest.length > 2 }), { status: 200 })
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

test('회의를 열면 이벤트를 모든 페이지 이어 받고, 타임라인은 끝(실시간 보드)에 있다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  assert.deepEqual(calls, ['/api/meetings/7/events?after=0', '/api/meetings/7/events?after=2', '/api/meetings/7/events?after=4'])
  assert.equal(replay.total, 5)
  assert.equal(replay.pos, 5)
  assert.equal(replay.active, false)
  assert.equal(replay.highlightSeq, null)
})

test('채팅 순번으로 열면 같은 캔버스가 그 시점 보드(읽기 전용)가 된다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  await replay.open(2)
  assert.equal(replay.active, true)
  assert.equal(replay.past, 2)
  assert.deepEqual(replay.board.list.map(el => [el.id, el.x]), [['31', 10]])
  replay.seek(4)
  assert.deepEqual(replay.board.list.map(el => [el.id, el.x]), [['31', 50]])
})

test('타임라인을 끝까지 옮겨도 읽기 전용 그대로고, 현재로 돌아가기를 눌러야 실시간 보드다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  replay.seek(3)
  assert.equal(replay.active, true)
  replay.seek(5)
  assert.equal(replay.active, true)
  assert.equal(replay.past, 5)
  assert.deepEqual(replay.board.list, []) // 5번에서 메모가 지워진 보드
  replay.seek(99)
  assert.equal(replay.past, 5)
  replay.goLive()
  assert.equal(replay.active, false)
  assert.equal(replay.pos, 5)
  replay.seek(1)
  replay.select(['31'])
  replay.goLive()
  assert.equal(replay.active, false)
  assert.deepEqual(replay.selectedIds, [])
})

test('불러오기 전에 ?seq로 열면 받은 뒤 그 순번으로 간다. 마지막보다 크면 마지막 순번 보드', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.open(3)
  assert.equal(replay.past, 3)
  replay.reset()
  await replay.open(99)
  assert.equal(replay.past, 5)
  assert.equal(replay.total, 5)
})

test('받은 범위 안의 순번이면 다시 받지 않고 옮기기만 한다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  const before = calls.length
  await replay.open(4)
  assert.equal(calls.length, before)
  assert.equal(replay.past, 4)
})

test('실시간으로 받은 다음 순번 이벤트는 타임라인 끝에 이어 붙는다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  replay.ingest([EVENTS[4], SIXTH]) // 이미 있는 5번은 건너뛴다
  assert.equal(replay.total, 6)
  assert.equal(replay.active, false)
  assert.equal(replay.pos, 6)
})

test('과거를 보는 중에 새 이벤트가 와도 보던 시점은 그대로다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  replay.seek(2)
  replay.ingest([SIXTH])
  assert.equal(replay.past, 2)
  assert.equal(replay.total, 6)
})

test('순번이 비어서 오면 처음부터 다시 받는다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  const seventh = { ...SIXTH, seq: 7, payload: { messageId: 104, content: '건너뜀' } }
  server.events = [...EVENTS, SIXTH, seventh]
  const before = calls.length
  replay.ingest([seventh])
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.ok(calls.length > before)
  assert.equal(replay.total, 7)
})

test('타임라인 위치의 채팅을 강조한다: 그 순번이나 그 앞의 가장 가까운 채팅', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  await replay.load()
  replay.seek(1)
  assert.equal(replay.highlightSeq, null)
  replay.seek(3)
  assert.equal(replay.highlightSeq, 2)
  replay.seek(4)
  assert.equal(replay.highlightSeq, 4)
})

test('이벤트가 하나도 없으면 0/0으로 열리고 실시간 보드 그대로다', async () => {
  serve({ events: [] })
  const replay = replayFor()
  await replay.load()
  assert.equal(replay.total, 0)
  assert.equal(replay.active, false)
  assert.equal(replay.error, null)
})

for (const [status, code, text] of [
  [401, 'UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.'],
  [403, 'FORBIDDEN', '이 회의 기록을 볼 권한이 없어요.'],
  [404, 'NOT_FOUND', '없는 회의예요.'],
]) {
  test(`${status} 오류면 안내 문구를 보여 주고 실시간 보드는 그대로 둔다`, async () => {
    serve({ events: [], fail: [status, { code, message: 'x' }] })
    const replay = replayFor()
    await replay.open(3)
    assert.equal(replay.error.status, status)
    assert.equal(replay.errorMessage, text)
    assert.equal(replay.active, false)
    assert.equal(replay.loading, false)
  })
}

test('순번이 빠진 기록이면 맞지 않는다고 알린다', async () => {
  serve({ events: [EVENTS[0], EVENTS[2]] })
  const replay = replayFor()
  await replay.load()
  assert.equal(replay.error.code, 'MISSING')
  assert.equal(replay.errorMessage, '회의 기록이 맞지 않아요.')
})

test('회의를 나가면(reset) 늦게 도착한 응답이 상태를 다시 채우지 않는다', async () => {
  serve({ events: EVENTS })
  const replay = replayFor()
  const loading = replay.load()
  replay.reset()
  await loading
  assert.equal(replay.loaded, false)
  assert.equal(replay.total, 0)
})

test('그 시점 보드에 있는 요소만 여러 개 고를 수 있고, 사라지는 시점으로 옮기면 그것만 빠진다', async () => {
  // 1~4는 같고, 5 둘째 메모 생성, 6 첫 메모 삭제(끝이라 실시간 보드)
  const second = { seq: 5, type: 'ELEMENT_CREATE', who: 5, el: 32, payload: memo(300, '친구 목록'), at: at(4) }
  serve({ events: [...EVENTS.slice(0, 4), second, { ...EVENTS[4], seq: 6, at: at(5) }] })
  const replay = replayFor()
  await replay.load()
  replay.seek(3)
  replay.select(['99'])
  assert.deepEqual(replay.selected, [])
  replay.seek(5)
  replay.select(['31', '32', '31', '99'])
  assert.deepEqual(replay.selectedIds, ['31', '32'])
  assert.deepEqual(replay.selected.map(el => [el.text, el.x]), [['가입 화면', 50], ['친구 목록', 300]])
  replay.seek(4) // 둘째 메모가 아직 없는 시점
  assert.deepEqual(replay.selectedIds, ['31'])
})

test('변경 이력은 그 요소를 바꾼 이벤트만 시간순으로, 설명은 이름과 종류로', () => {
  assert.deepEqual(historyOf(EVENTS, '31').map(e => e.seq), [1, 3, 5])
  assert.deepEqual(historyOf(EVENTS, 99), [])
  const { kind, describe } = describer(EVENTS, who => ({ 5: '지호', 8: '민준' })[who])
  assert.equal(kind(EVENTS[2]), '메모 수정')
  assert.equal(describe(EVENTS[0]), '지호 메모 추가')
  assert.equal(describe(EVENTS[1]), '민준 채팅')
  assert.equal(describe(null), '시작')
})

test('되살린 요소의 변경 이력은 원본의 가져온 시점까지 이어진다', () => {
  const event = (seq, type, el, payload = {}) => ({ seq, type, who: 5, el, payload, at: at(seq) })
  const events = [
    event(1, 'ELEMENT_CREATE', 31, memo(10, '안건')),
    event(2, 'ELEMENT_UPDATE', 31),
    event(3, 'ELEMENT_CREATE', 32, { ...memo(34, '안건'), restoredFrom: { elementId: 31, seq: 2 } }),
    event(4, 'ELEMENT_UPDATE', 31), // 가져온 뒤 원본에 생긴 변경
    event(5, 'ELEMENT_DELETE', 32),
    event(6, 'ELEMENT_CREATE', 33, { ...memo(34, '안건'), restoredFrom: { elementId: 32, seq: 5 } }),
    event(7, 'ELEMENT_UPDATE', 33),
  ]
  assert.deepEqual(historyOf(events, '33').map(e => e.seq), [1, 2, 3, 5, 6, 7])
  assert.deepEqual(historyOf(events, '31').map(e => e.seq), [1, 2, 4])
  const { kind } = describer(events, () => '지호')
  assert.deepEqual([kind(events[0]), kind(events[2])], ['메모 추가', '메모 복원'])
  // 출처가 자기보다 뒤를 가리키는 잘못된 기록에도 멈춘다.
  const broken = [event(1, 'ELEMENT_CREATE', 40, { ...memo(0, ''), restoredFrom: { elementId: 40, seq: 1 } })]
  assert.deepEqual(historyOf(broken, 40).map(e => e.seq), [1])
})

test('과거 요소를 가져올 때는 새 ID로 만들고, 현재 보드에 아직 있으면 비켜 놓는다', () => {
  const el = { id: '31', type: 'memo', version: 3, x: 50, y: 40, width: 176, height: 156, text: '가입 화면', fill: 'yellow' }
  const fresh = restoredElement(el, { newId: () => 'new-1' })
  assert.deepEqual(fresh, { type: 'memo', x: 50, y: 40, width: 176, height: 156, text: '가입 화면', fill: 'yellow', id: 'new-1' })
  const moved = restoredElement(el, { newId: () => 'new-2', exists: true })
  assert.equal(moved.x, 50 + RESTORE_OFFSET)
  assert.equal(moved.y, 40 + RESTORE_OFFSET)
  assert.equal(el.x, 50)
})

test('?seq 값은 양의 정수만 받는다', () => {
  assert.equal(parseSeq('12'), 12)
  assert.equal(parseSeq(['3', '4']), 3)
  for (const bad of [undefined, null, '', '0', '-1', '1.5', 'abc', '12abc']) assert.equal(parseSeq(bad), null, String(bad))
})

test('채팅 강조 위치와 오류 문구', () => {
  assert.equal(chatAt(EVENTS, 0), null)
  assert.equal(chatAt(EVENTS, 5), 4)
  assert.equal(replayErrorMessage({ code: 'NETWORK_ERROR' }), '서버에 연결할 수 없어요.')
  assert.equal(replayErrorMessage({ status: 500 }), '회의 기록을 불러오지 못했어요.')
})
