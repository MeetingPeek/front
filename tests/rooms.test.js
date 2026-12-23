import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

// 브라우저 sessionStorage 대신 쓰는 메모리 저장소. 스토어를 import하기 전에 준비합니다.
const memory = new Map()
globalThis.sessionStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
}

const { useAuthStore } = await import('../src/auth/store.js')
const { hasUnreadActivity, useRoomStore } = await import('../src/chat/rooms.js')

const TEAM = { chatroomId: 1, name: '팀 회의' }
const STUDY = { chatroomId: 2, name: '스터디' }

let calls, list
function serve(rooms) {
  calls = []
  list = rooms
  globalThis.fetch = async (url, init) => {
    calls.push(`${init.method} ${new URL(url).pathname} ${init.headers.Authorization}`)
    return new Response(JSON.stringify(list), { status: 200 })
  }
}

function loggedIn() {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.setToken('jwt-1')
  return useRoomStore()
}

beforeEach(() => memory.clear())

test('왼쪽 줄과 워크스페이스 화면이 동시에 불러도 목록 요청은 한 번만 보낸다', async () => {
  serve([TEAM])
  const rooms = loggedIn()
  const [a, b] = await Promise.all([rooms.load(), rooms.load()])
  assert.equal(a, b)
  assert.deepEqual(calls, ['GET /api/chatroom Bearer jwt-1'])
  assert.deepEqual(rooms.rooms.map(r => r.name), ['팀 회의'])
  assert.equal(rooms.loaded, true)
})

test('요청이 끝난 뒤 다시 부르면 서버 목록을 새로 받는다', async () => {
  serve([TEAM])
  const rooms = loggedIn()
  await rooms.load()
  list = [STUDY, TEAM]
  await rooms.load()
  assert.equal(calls.length, 2)
  assert.deepEqual(rooms.rooms.map(r => r.chatroomId), [2, 1])
})

test('만든 워크스페이스는 목록 맨 앞에 한 번만 들어간다', async () => {
  serve([TEAM])
  const rooms = loggedIn()
  await rooms.load()
  rooms.add(STUDY)
  rooms.add(STUDY)
  assert.deepEqual(rooms.rooms.map(r => r.chatroomId), [2, 1])
})

test('나가거나 삭제한 방은 이전 목록 응답이 도착해도 다시 표시하지 않는다', async () => {
  serve([TEAM, STUDY])
  const rooms = loggedIn()
  await rooms.load()
  const late = rooms.load()
  rooms.remove(TEAM.chatroomId)
  await late
  assert.deepEqual(rooms.rooms, [STUDY])
  list = [STUDY]
  await rooms.load()
  assert.deepEqual(rooms.rooms, [STUDY])
})

test('읽음 응답과 오래된 목록이 읽는 도중 도착한 새 활동을 숨기지 않는다', async () => {
  serve([{ ...TEAM, activityId: 10, seenActivityId: 0 }])
  const rooms = loggedIn()
  await rooms.load()
  const fetchList = globalThis.fetch
  let finishRead
  globalThis.fetch = (url, init) => {
    if (init.method !== 'POST') return fetchList(url, init)
    assert.equal(new URL(url).pathname, '/api/chatroom/1/activity/read')
    assert.deepEqual(JSON.parse(init.body), { activityId: 10 })
    return new Promise(resolve => { finishRead = resolve })
  }
  assert.equal(hasUnreadActivity(rooms.rooms[0]), true)
  const reading = rooms.markActivitySeen(1)
  rooms.recordActivity({ chatroomId: 1, activityId: 11 })
  finishRead(new Response(JSON.stringify({ seenActivityId: 10 }), { status: 200 }))
  await reading
  await rooms.load()
  assert.equal(hasUnreadActivity(rooms.rooms[0]), true)
  rooms.recordActivity({ chatroomId: 1, seenActivityId: 11 })
  await rooms.load()
  assert.equal(hasUnreadActivity(rooms.rooms[0]), false)
})

test('로그아웃하면 목록을 비우고 늦게 온 응답은 버린다', async () => {
  serve([TEAM])
  const rooms = loggedIn()
  const late = rooms.load()
  rooms.reset()
  await late
  assert.deepEqual(rooms.rooms, [])
  assert.equal(rooms.loaded, false)
})
