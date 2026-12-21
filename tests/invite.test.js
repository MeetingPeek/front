import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

// 브라우저 sessionStorage 대신 쓰는 메모리 저장소. 스토어를 import하기 전에 준비합니다.
const memory = new Map()
globalThis.sessionStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
}

const { useAuthStore } = await import('../src/auth/store.js')
const { useInviteStore, inviteMessage, inviteState } = await import('../src/chat/invites.js')

const JIHO = { userId: 5, loginId: 'jiho', nickname: '지호' }
const INVITE = { chatroomId: 7, name: '회의실', requesterUserId: 12, nickname: '민지', inviteToken: 'user-42', expiresAt: '2099-12-22T03:00:00Z' }

// 서버 흉내: 받은 초대 목록을 들고 있고, 응답하면 목록에서 뺍니다.
let calls, server
function serve(state) {
  calls = []
  server = state
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname
    const body = init.body && JSON.parse(init.body)
    calls.push({ path, method: init.method, auth: init.headers.Authorization, body })
    const reply = (status, data) => new Response(JSON.stringify(data), { status })
    if (server.fail?.[`${init.method} ${path}`]) return reply(...server.fail[`${init.method} ${path}`])
    if (init.method === 'GET' && path === '/api/chatroom/invites/received') return reply(200, server.received)
    if (init.method === 'GET' && path === '/api/chatroom/7/invites/pending' && server.pending) return reply(200, server.pending)
    const direct = path.match(/^\/api\/chatroom\/(\d+)\/invite\/user$/)
    if (init.method === 'POST' && direct) {
      return reply(201, { chatroomId: Number(direct[1]), inviteToken: 'user-' + body.userId, expiresAt: '2099-12-22T03:00:00Z' })
    }
    const respond = path.match(/^\/api\/chatroom\/invite\/(.+)$/)
    if (init.method === 'POST' && respond) {
      const token = decodeURIComponent(respond[1])
      const invite = server.received.find(i => i.inviteToken === token)
      server.received = server.received.filter(i => i !== invite)
      const accept = body.decision === 'ACCEPT'
      return reply(200, { chatroomId: invite.chatroomId, decision: body.decision, member: accept ? { userId: 5 } : null })
    }
    return reply(404, { code: 'NOT_FOUND', message: '없음' })
  }
}

function loggedIn() {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.setToken('jwt-1')
  auth.user = JIHO
  return useInviteStore()
}

beforeEach(() => memory.clear())

test('받은 워크스페이스 초대를 토큰을 붙여 불러오고 개수를 센다', async () => {
  serve({ received: [INVITE] })
  const invites = loggedIn()
  await invites.load()
  assert.equal(invites.count, 1)
  assert.equal(invites.loaded, true)
  assert.deepEqual(calls[0], { path: '/api/chatroom/invites/received', method: 'GET', auth: 'Bearer jwt-1', body: undefined })
})

test('친구를 바로 초대하면 userId를 본문에 담아 보내고 대기 중으로 표시한다', async () => {
  serve({ received: [] })
  const invites = loggedIn()
  await invites.invite(7, 23)
  assert.deepEqual(calls[0], { path: '/api/chatroom/7/invite/user', method: 'POST', auth: 'Bearer jwt-1', body: { userId: 23 } })
  assert.equal(invites.isPending(7, 23), true)
  assert.equal(invites.isPending(8, 23), false)
  // 만료 시각이 지나면 다시 초대할 수 있다
  assert.equal(invites.isPending(7, 23, Date.parse('2100-01-01T00:00:00Z')), false)
})

test('이미 대기 중인 초대라는 409를 받으면 대기 중으로 남기고 오류를 넘긴다', async () => {
  serve({ received: [], fail: { 'POST /api/chatroom/7/invite/user': [409, { code: 'INVITE_PENDING', message: '대기 중' }] } })
  const invites = loggedIn()
  await assert.rejects(invites.invite(7, 23), e => e.code === 'INVITE_PENDING')
  assert.equal(invites.isPending(7, 23), true)
})

test('친구가 아니라는 오류는 대기 중으로 표시하지 않는다', async () => {
  serve({ received: [], fail: { 'POST /api/chatroom/7/invite/user': [403, { code: 'INVITE_NOT_FRIEND', message: '친구 아님' }] } })
  const invites = loggedIn()
  await assert.rejects(invites.invite(7, 23), e => e.code === 'INVITE_NOT_FRIEND')
  assert.equal(invites.isPending(7, 23), false)
})

test('방별 대기 초대를 불러오면 그 방의 대기 중 표시를 서버 목록으로 바꾼다', async () => {
  serve({ received: [], pending: [{ receiverUserId: 24, requesterUserId: 12, expiresAt: '2099-12-22T03:00:00Z' }] })
  const invites = loggedIn()
  invites.markPending(7, 23) // 서버에서는 이미 처리된 이 탭의 옛 표시
  invites.markPending(8, 23) // 다른 방 표시는 그대로 둔다
  await invites.loadPending(7)
  assert.deepEqual(calls[0], { path: '/api/chatroom/7/invites/pending', method: 'GET', auth: 'Bearer jwt-1', body: undefined })
  assert.equal(invites.isPending(7, 24), true)
  assert.equal(invites.isPending(7, 23), false)
  assert.equal(invites.isPending(8, 23), true)
})

test('방별 대기 초대 API가 없는 서버(404)면 오류를 넘기고 이 탭의 표시는 그대로 둔다', async () => {
  serve({ received: [] })
  const invites = loggedIn()
  invites.markPending(7, 23)
  await assert.rejects(invites.loadPending(7), e => e.status === 404)
  assert.equal(invites.isPending(7, 23), true)
})

test('초대를 수락하면 ACCEPT를 보내고 받은 목록에서 빠진다', async () => {
  serve({ received: [INVITE] })
  const invites = loggedIn()
  await invites.load()
  const result = await invites.respond(INVITE, true)
  assert.equal(result.chatroomId, 7)
  const post = calls.find(c => c.method === 'POST')
  assert.equal(post.path, '/api/chatroom/invite/user-42')
  assert.deepEqual(post.body, { decision: 'ACCEPT' })
  assert.equal(invites.count, 0)
})

test('초대를 거절하면 REJECT를 보내고 받은 목록에서 빠진다', async () => {
  serve({ received: [INVITE] })
  const invites = loggedIn()
  await invites.load()
  const result = await invites.respond(INVITE, false)
  assert.equal(result.member, null)
  assert.deepEqual(calls.find(c => c.method === 'POST').body, { decision: 'REJECT' })
  assert.equal(invites.count, 0)
})

test('만료된 초대에 응답하면 목록을 다시 불러온 뒤 오류를 알린다', async () => {
  serve({ received: [INVITE] })
  const invites = loggedIn()
  await invites.load()
  server.received = []
  server.fail = { 'POST /api/chatroom/invite/user-42': [410, { code: 'INVITE_EXPIRED', message: '만료' }] }
  await assert.rejects(invites.respond(INVITE, true), e => e.code === 'INVITE_EXPIRED')
  assert.equal(invites.count, 0)
})

test('로그아웃으로 토큰이 바뀌면 받은 초대와 보낸 초대 표시를 지운다', async () => {
  serve({ received: [INVITE] })
  const invites = loggedIn()
  await invites.load()
  invites.markPending(7, 23)
  useAuthStore().clear()
  await nextTick()
  assert.equal(invites.count, 0)
  assert.equal(invites.isPending(7, 23), false)
})

test('멤버 초대 창의 친구 상태: 멤버, 대기 중, 초대 가능', () => {
  const memberIds = new Set([1])
  const isPending = (roomId, userId) => roomId === 7 && userId === 2
  assert.equal(inviteState({ userId: 1 }, { roomId: 7, memberIds, isPending }), 'member')
  assert.equal(inviteState({ userId: 2 }, { roomId: 7, memberIds, isPending }), 'pending')
  assert.equal(inviteState({ userId: 3 }, { roomId: 7, memberIds, isPending }), 'available')
})

test('초대 오류 문구', () => {
  assert.equal(inviteMessage({ code: 'CHATROOM_FULL' }), '워크스페이스 정원(10명)이 다 찼어요.')
  assert.equal(inviteMessage({ code: 'INVITE_EXPIRED' }), '만료된 초대예요.')
  assert.equal(inviteMessage({ code: 'SOMETHING_NEW' }), '잠시 후 다시 시도해 주세요.')
})
