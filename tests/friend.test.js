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
const { useFriendStore, matchFriends } = await import('../src/friend/store.js')
const { messageFor, sendErrorMessage } = await import('../src/friend/messages.js')

const JIHO = { userId: 5, loginId: 'jiho', nickname: '지호' }
const SEOYUN_REQUEST = { requesterUserId: 8, loginId: 'seoyun', nickname: '서윤', createdAt: '2026-12-19T02:00:00Z' }

// 서버 흉내: 받은 요청과 친구 목록을 들고 있고, 수락하면 요청을 친구로 옮깁니다.
let calls, server
function serve(state) {
  calls = []
  server = state
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname
    const body = init.body && JSON.parse(init.body)
    calls.push({ path, method: init.method, auth: init.headers.Authorization, body })
    const reply = (status, data) => new Response(data === undefined ? null : JSON.stringify(data), { status })
    if (server.fail?.[`${init.method} ${path}`]) return reply(...server.fail[`${init.method} ${path}`])
    if (init.method === 'GET' && path === '/api/friend') return reply(200, server.friends)
    if (init.method === 'GET' && path === '/api/friend/request') return reply(200, server.received)
    if (init.method === 'GET' && path === '/api/friend/request/sent') return reply(200, server.sent ?? [])
    if (init.method === 'POST' && path === '/api/friend/request/user') {
      if (server.friends.some(f => f.userId === body.userId)) return reply(409, { code: 'FRIEND_REQUEST_CONFLICT', message: '이미 친구' })
      server.sent = [{ receiverUserId: body.userId, createdAt: '2026-12-22T03:00:00Z' }, ...(server.sent ?? [])]
      return reply(201, { requesterUserId: 5, receiverUserId: body.userId, status: 'PENDING' })
    }
    const target = path.match(/^\/api\/friend\/(\d+)$/)
    if (init.method === 'DELETE' && target) {
      server.friends = server.friends.filter(friend => friend.userId !== Number(target[1]))
      return reply(204)
    }
    if (init.method === 'POST' && path === '/api/friend/request') return reply(201, { requesterUserId: 5, receiverUserId: 9, status: 'PENDING' })
    const m = path.match(/^\/api\/friend\/request\/(\d+)$/)
    if (init.method === 'POST' && m) {
      const r = server.received.find(x => x.requesterUserId === Number(m[1]))
      server.received = server.received.filter(x => x !== r)
      if (body.accept) server.friends = [...server.friends, { userId: r.requesterUserId, loginId: r.loginId, nickname: r.nickname }]
      return reply(200, { status: body.accept ? 'ACCEPTED' : 'REJECTED' })
    }
    return reply(404, { code: 'NOT_FOUND', message: '없음' })
  }
}

function loggedIn() {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.setToken('jwt-1')
  auth.user = JIHO
  return useFriendStore()
}

beforeEach(() => memory.clear())

test('친구 목록과 받은 요청을 토큰을 붙여 함께 불러온다', async () => {
  serve({ friends: [{ userId: 3, loginId: 'minjun', nickname: '민준' }], received: [SEOYUN_REQUEST] })
  const friend = loggedIn()
  await friend.load()
  assert.deepEqual(friend.friends.map(f => f.nickname), ['민준'])
  assert.equal(friend.requestCount, 1)
  assert.equal(friend.loaded, true)
  assert.deepEqual(calls.map(c => `${c.method} ${c.path} ${c.auth}`).sort(), [
    'GET /api/friend Bearer jwt-1',
    'GET /api/friend/request Bearer jwt-1',
    'GET /api/friend/request/sent Bearer jwt-1',
  ])
})

test('친구 요청은 로그인 아이디를 본문에 담아 보낸다', async () => {
  serve({ friends: [], received: [] })
  const friend = loggedIn()
  await friend.send('seoyun')
  assert.deepEqual(calls[0], { path: '/api/friend/request', method: 'POST', auth: 'Bearer jwt-1', body: { loginId: 'seoyun' } })
})

test('수락하면 받은 요청에서 빠지고 친구 목록에 바로 보인다', async () => {
  serve({ friends: [], received: [SEOYUN_REQUEST] })
  const friend = loggedIn()
  await friend.load()
  const result = await friend.respond(8, true)
  assert.deepEqual(result, { status: 'ACCEPTED' })
  assert.equal(calls.find(c => c.method === 'POST').path, '/api/friend/request/8')
  assert.deepEqual(calls.find(c => c.method === 'POST').body, { accept: true })
  assert.equal(friend.requestCount, 0)
  assert.deepEqual(friend.friends.map(f => f.loginId), ['seoyun'])
})

test('거절하면 요청만 사라지고 친구 목록은 그대로다', async () => {
  serve({ friends: [], received: [SEOYUN_REQUEST] })
  const friend = loggedIn()
  await friend.load()
  await friend.respond(8, false)
  assert.equal(friend.requestCount, 0)
  assert.deepEqual(friend.friends, [])
})

test('친구 삭제는 대상 ID로 요청하고 해당 친구만 목록에서 지운다', async () => {
  const seoyun = { userId: 8, loginId: 'seoyun', nickname: '서윤' }
  const minjun = { userId: 3, loginId: 'minjun', nickname: '민준' }
  serve({ friends: [seoyun, minjun], received: [] })
  const friend = loggedIn()
  await friend.load()
  await friend.remove(8)
  assert.deepEqual(calls.find(c => c.method === 'DELETE'), {
    path: '/api/friend/8', method: 'DELETE', auth: 'Bearer jwt-1', body: undefined,
  })
  assert.deepEqual(friend.friends, [minjun])
})

test('친구 삭제가 실패하면 기존 목록을 보존한다', async () => {
  const seoyun = { userId: 8, loginId: 'seoyun', nickname: '서윤' }
  serve({ friends: [seoyun], received: [], fail: { 'DELETE /api/friend/8': [500, { code: 'INTERNAL_ERROR' }] } })
  const friend = loggedIn()
  await friend.load()
  await assert.rejects(friend.remove(8), e => e.status === 500)
  assert.deepEqual(friend.friends, [seoyun])
})

test('이미 처리된 요청이면 목록을 다시 불러온 뒤 오류를 알린다', async () => {
  serve({ friends: [], received: [SEOYUN_REQUEST] })
  const friend = loggedIn()
  await friend.load()
  // 다른 기기에서 먼저 수락해서 서버에는 요청이 없는 상황
  server.received = []
  server.fail = { 'POST /api/friend/request/8': [409, { code: 'FRIEND_REQUEST_ALREADY_PROCESSED', message: '이미 처리' }] }
  await assert.rejects(friend.respond(8, true), e => e.code === 'FRIEND_REQUEST_ALREADY_PROCESSED')
  assert.equal(friend.requestCount, 0)
})

test('로그인이 만료되면 401 오류를 그대로 넘긴다', async () => {
  serve({ friends: [], received: [], fail: { 'GET /api/friend': [401, { code: 'UNAUTHORIZED', message: '로그인 필요' }] } })
  const friend = loggedIn()
  await assert.rejects(friend.load(), e => e.status === 401)
  assert.equal(friend.loaded, false)
  assert.equal(friend.loading, false)
})

test('친구 추가 오류 문구: 본인 아이디, 잘못된 입력, 없는 아이디, 이미 친구', () => {
  assert.equal(sendErrorMessage(null, 'jiho', 'jiho'), '내 아이디로는 친구 요청을 보낼 수 없어요.')
  assert.equal(sendErrorMessage({ code: 'INVALID_REQUEST' }, 'a b', 'jiho'), '아이디를 다시 확인해 주세요.')
  assert.equal(sendErrorMessage({ code: 'USER_NOT_FOUND' }, 'nobody', 'jiho'), '그 아이디를 찾을 수 없어요.')
  assert.equal(sendErrorMessage({ code: 'FRIEND_REQUEST_CONFLICT' }, 'seoyun', 'jiho'), '이미 친구이거나 요청을 주고받은 상태예요.')
  assert.equal(messageFor({ code: 'NETWORK_ERROR' }), '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(messageFor({ code: 'SOMETHING_NEW' }), '잠시 후 다시 시도해 주세요.')
})

test('친구 검색은 닉네임과 아이디에서 대소문자 없이 찾는다', () => {
  const list = [
    { userId: 1, loginId: 'jiho', nickname: '박지호' },
    { userId: 2, loginId: 'Yunha', nickname: '김윤하' },
  ]
  assert.deepEqual(matchFriends(list, '윤하').map(f => f.userId), [2])
  assert.deepEqual(matchFriends(list, 'YUN').map(f => f.userId), [2])
  assert.deepEqual(matchFriends(list, '  ').map(f => f.userId), [1, 2])
  assert.deepEqual(matchFriends(list, '없는 사람'), [])
})

test('워크스페이스 멤버에게 사용자 번호로 신청하면 "요청 보냄"이 되고, 다시 불러와도 유지된다', async () => {
  serve({ friends: [{ userId: 3, loginId: 'minjun', nickname: '민준' }], received: [SEOYUN_REQUEST] })
  const friend = loggedIn()
  await friend.load()
  assert.equal(friend.relationOf(JIHO.userId), 'me')
  assert.equal(friend.relationOf(3), 'friend')
  assert.equal(friend.relationOf(SEOYUN_REQUEST.requesterUserId), 'received')
  assert.equal(friend.relationOf(23), 'none')
  await friend.sendTo(23)
  assert.deepEqual(calls.at(-1), { path: '/api/friend/request/user', method: 'POST', auth: 'Bearer jwt-1', body: { userId: 23 } })
  assert.equal(friend.relationOf(23), 'sent')
  await friend.load()
  assert.equal(friend.relationOf(23), 'sent')
})

test('이미 친구가 된 멤버에게 신청하면(409) 목록을 다시 불러와 버튼을 고친다', async () => {
  serve({ friends: [], received: [] })
  const friend = loggedIn()
  await friend.load()
  server.friends = [{ userId: 23, loginId: 'jiyu', nickname: '지유' }]
  await assert.rejects(friend.sendTo(23), e => e.code === 'FRIEND_REQUEST_CONFLICT')
  assert.equal(friend.relationOf(23), 'friend')
})
