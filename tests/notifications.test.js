import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

const memory = new Map()
globalThis.sessionStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
}

const { useAuthStore } = await import('../src/auth/store.js')
const { useFriendStore } = await import('../src/friend/store.js')
const { useInviteStore } = await import('../src/chat/invites.js')
const { useDirectChatStore } = await import('../src/chat/direct.js')
const { useNotificationStore, friendToast, inviteToast } = await import('../src/app/notifications.js')

const JIHO = { userId: 5, loginId: 'jiho', nickname: '지호' }
const INVITE = { chatroomId: 7, name: '회의실', requesterUserId: 12, nickname: '민지', inviteToken: 'user-42', expiresAt: '2099-12-22T03:00:00Z' }

// 서버 흉내: 알림이 오면 상태를 먼저 바꿔 두고 이벤트를 넘깁니다.
let server, gets
function serve(state) {
  server = state
  gets = []
  globalThis.fetch = async url => {
    const path = new URL(url).pathname
    gets.push(path)
    const data = {
      '/api/friend': server.friends,
      '/api/friend/request': server.received,
      '/api/chatroom/invites/received': server.invites,
      '/api/direct-chat': server.directChats ?? [],
    }[path]
    return new Response(JSON.stringify(data ?? { code: 'NOT_FOUND' }), { status: data ? 200 : 404 })
  }
}

// 가짜 소켓: 열린 연결 기록만 남기고, 테스트가 onConnect와 이벤트를 직접 부릅니다.
let sockets
function fakeConnect(options) {
  const socket = { options, closed: false, close() { this.closed = true } }
  sockets.push(socket)
  return socket
}

function setup() {
  setActivePinia(createPinia())
  sockets = []
  const auth = useAuthStore()
  const notification = useNotificationStore()
  notification.start(fakeConnect)
  return { auth, notification, friend: useFriendStore(), invites: useInviteStore() }
}

async function login(auth, token = 'jwt-1') {
  auth.setToken(token)
  auth.user = JIHO
  await nextTick()
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => memory.clear())

test('로그인하면 토큰으로 알림 연결을 열고, 로그아웃하면 닫는다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth } = setup()
  assert.equal(sockets.length, 0)
  await login(auth)
  assert.equal(sockets.length, 1)
  assert.equal(sockets[0].options.token, 'jwt-1')
  auth.clear()
  await nextTick()
  assert.equal(sockets[0].closed, true)
  assert.equal(sockets.length, 1)
})

test('다른 계정으로 바뀌면 이전 연결을 닫고 새 토큰으로 다시 연다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth } = setup()
  await login(auth, 'jwt-1')
  await login(auth, 'jwt-2')
  assert.equal(sockets[0].closed, true)
  assert.equal(sockets[1].options.token, 'jwt-2')
})

test('연결(재연결 포함)되면 친구·요청·초대·1:1 채팅 목록을 다시 불러온다', async () => {
  serve({ friends: [], received: [], invites: [INVITE] })
  const { auth, invites, notification } = setup()
  await login(auth)
  sockets[0].options.onConnect()
  await settle()
  assert.deepEqual([...gets].sort(), ['/api/chatroom/invites/received', '/api/direct-chat', '/api/friend', '/api/friend/request'])
  assert.equal(invites.count, 1)
  assert.equal(notification.connected, true)
})

test('상대가 1:1 채팅을 열면 사이드바 목록을 갱신하고 계정 변경 시 비운다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  const chat = { chatroomId: 20, userId: 12, nickname: '민지' }
  server.directChats = [chat]
  await sockets[0].options.onRoomEvent({ type: 'DIRECT_CHAT_OPENED', chatroomId: 20, requesterUserId: 12, receiverUserId: 5 })
  assert.deepEqual(direct.chats, [chat])
  auth.clear()
  assert.deepEqual(direct.chats, [])
})

test('친구 요청 알림이 오면 받은 요청과 배지를 새로고침 없이 갱신하고 토스트를 띄운다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, friend, notification } = setup()
  await login(auth)
  server.received = [{ requesterUserId: 12, loginId: 'minji', nickname: '민지', createdAt: '2026-12-21T02:00:00Z' }]
  await sockets[0].options.onFriendEvent({ type: 'FRIEND_REQUEST_RECEIVED', requesterUserId: 12, receiverUserId: 5, loginId: 'minji', nickname: '민지' })
  assert.equal(friend.requestCount, 1)
  assert.equal(notification.badgeCount, 1)
  assert.equal(notification.toast.text, '민지님이 친구 요청을 보냈어요')
})

test('친구 수락 알림이 오면 친구 목록을 갱신하고 상대 이름으로 알린다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, friend, notification } = setup()
  await login(auth)
  server.friends = [{ userId: 23, loginId: 'seoyun', nickname: '서윤' }]
  await sockets[0].options.onFriendEvent({ type: 'FRIEND_REQUEST_ACCEPTED', requesterUserId: 5, receiverUserId: 23 })
  assert.deepEqual(friend.friends.map(f => f.userId), [23])
  assert.equal(notification.toast.text, '서윤님이 친구 요청을 수락했어요')
})

test('워크스페이스 초대 알림이 오면 받은 초대와 배지를 갱신하고 토스트를 띄운다', async () => {
  serve({ friends: [], received: [{ requesterUserId: 9, loginId: 'a', nickname: '가', createdAt: '' }], invites: [] })
  const { auth, friend, invites, notification } = setup()
  await login(auth)
  await friend.load()
  server.invites = [INVITE]
  await sockets[0].options.onRoomEvent({ type: 'INVITE_RECEIVED', chatroomId: 7, requesterUserId: 12, receiverUserId: 5, inviteToken: 'user-42', expiresAt: INVITE.expiresAt })
  assert.equal(invites.count, 1)
  // 배지는 받은 친구 요청과 받은 초대를 합친 수
  assert.equal(notification.badgeCount, 2)
  assert.equal(notification.toast.text, "민지님이 '회의실' 워크스페이스에 초대했어요")
})

test('초대한 친구가 들어오면 대기 중 표시를 풀고 방 알림을 구독자에게 넘긴다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, invites, notification } = setup()
  await login(auth)
  invites.markPending(7, 23)
  const seen = []
  const stop = notification.onRoom(event => seen.push(event.type))
  await sockets[0].options.onRoomEvent({ type: 'MEMBER_JOINED', chatroomId: 7, userId: 23 })
  assert.equal(invites.isPending(7, 23), false)
  assert.deepEqual(seen, ['MEMBER_JOINED'])
  stop()
  await sockets[0].options.onRoomEvent({ type: 'MEMBER_JOINED', chatroomId: 7, userId: 24 })
  assert.deepEqual(seen, ['MEMBER_JOINED'])
})

test('초대받은 친구가 거절하면 대기 중 표시를 풀어 다시 초대할 수 있다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, invites } = setup()
  await login(auth)
  invites.markPending(7, 23)
  await sockets[0].options.onRoomEvent({ type: 'INVITE_REJECTED', chatroomId: 7, requesterUserId: 5, receiverUserId: 23 })
  assert.equal(invites.isPending(7, 23), false)
})

test('알림 문구는 이벤트 종류마다 다르고, 이름을 못 찾으면 기본 문구를 쓴다', () => {
  assert.equal(friendToast({ type: 'FRIEND_REQUEST_ACCEPTED', receiverUserId: 99 }, []), '친구 요청이 수락됐어요')
  assert.equal(friendToast({ type: 'FRIEND_REQUEST_REJECTED', requesterUserId: 5, receiverUserId: 23 }), '보낸 친구 요청이 거절됐어요')
  assert.equal(friendToast({ type: 'UNKNOWN' }), '')
  assert.equal(inviteToast({ inviteToken: 'user-1' }, []), '워크스페이스 초대를 받았어요')
})
