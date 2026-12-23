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
const { useRoomStore } = await import('../src/chat/rooms.js')
const { useNotificationStore, friendToast, inviteToast } = await import('../src/app/notifications.js')

const JIHO = { userId: 5, loginId: 'jiho', nickname: '지호' }
const INVITE = { chatroomId: 7, name: '회의실', requesterUserId: 12, nickname: '민지', inviteToken: 'user-42', expiresAt: '2099-12-22T03:00:00Z' }

// 서버 흉내: 알림이 오면 상태를 먼저 바꿔 두고 이벤트를 넘깁니다.
let server, gets
function serve(state) {
  server = state
  gets = []
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname
    const read = path.match(/^\/api\/direct-chat\/(\d+)\/read$/)
    if (init.method === 'POST' && read) {
      const { messageId } = JSON.parse(init.body)
      server.reads = [...(server.reads ?? []), { chatroomId: Number(read[1]), messageId }]
      return new Response(JSON.stringify({ chatroomId: Number(read[1]), messageId, unreadCount: 0 }), { status: 200 })
    }
    gets.push(path)
    const data = {
      '/api/friend': server.friends,
      '/api/friend/request': server.received,
      '/api/friend/request/sent': server.sent ?? [],
      '/api/chatroom/invites/received': server.invites,
      '/api/direct-chat': server.directChats ?? [],
      '/api/chatroom': server.rooms ?? [],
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

test('연결(재연결 포함)되면 친구·요청·초대·워크스페이스·1:1 채팅 목록을 다시 불러온다', async () => {
  serve({ friends: [], received: [], invites: [INVITE] })
  const { auth, invites, notification } = setup()
  await login(auth)
  sockets[0].options.onConnect()
  await settle()
  assert.deepEqual([...gets].sort(), ['/api/chatroom', '/api/chatroom/invites/received', '/api/direct-chat', '/api/friend', '/api/friend/request', '/api/friend/request/sent'])
  assert.equal(invites.count, 1)
  assert.equal(notification.connected, true)
})

test('메시지가 없는 새 1:1 방은 열 수 있어도 사이드바에는 표시하지 않는다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  const chat = { chatroomId: 20, userId: 12, nickname: '민지' }
  server.directChats = [chat]
  await sockets[0].options.onRoomEvent({ type: 'DIRECT_CHAT_OPENED', chatroomId: 20, requesterUserId: 12, receiverUserId: 5 })
  assert.deepEqual(direct.chats, [chat])
  assert.deepEqual(direct.conversations, [])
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

const MINJI_CHAT = { chatroomId: 20, userId: 12, nickname: '민지', lastMessage: null, unreadCount: 0 }
const dm = (messageId, content = '하이', chatroomId = 20) =>
  ({ type: 'DIRECT_MESSAGE_RECEIVED', chatroomId, senderUserId: 12, messageId, content, at: '2026-12-22T03:00:00Z' })

test('1:1 새 메시지가 오면 안 읽은 수를 올리고 맨 위로 올린 뒤 알린다. 같은 메시지는 한 번만 센다', async () => {
  serve({ friends: [], received: [], invites: [], directChats: [MINJI_CHAT, { chatroomId: 30, userId: 13, nickname: '서윤', lastMessage: { messageId: 50 }, unreadCount: 0 }] })
  const { auth, notification } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  await direct.load()
  assert.deepEqual(direct.conversations.map(c => c.chatroomId), [30], '메시지가 없는 방은 숨김')
  await sockets[0].options.onRoomEvent(dm(60))
  await sockets[0].options.onRoomEvent(dm(60))
  assert.deepEqual(direct.conversations.map(c => [c.chatroomId, c.unreadCount]), [[20, 1], [30, 0]])
  assert.equal(direct.unreadTotal(), 1)
  assert.equal(notification.toast.text, '민지: 하이')
})

test('내가 보낸 메시지도 다른 화면에 열린 사이드바 순서를 바꾸고 안 읽음은 유지한다', async () => {
  const other = { chatroomId: 30, userId: 19, lastMessage: { messageId: 50 } }
  serve({ friends: [JIHO], received: [], invites: [], directChats: [MINJI_CHAT, other] })
  const { auth, notification } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  await direct.load()
  const oldSnapshot = direct.load()
  await sockets[0].options.onRoomEvent({ ...dm(60), type: 'DIRECT_MESSAGE_SENT', senderUserId: JIHO.userId })
  await oldSnapshot
  assert.deepEqual(direct.conversations.map(c => c.chatroomId), [20, 30])
  assert.equal(direct.conversations[0].unreadCount, 0)
  assert.equal(notification.toast, null)
})

test('워크스페이스 알림을 받으면 이전 REST 응답이 도착해도 최신 방이 맨 위에 남는다', async () => {
  serve({ friends: [], received: [], invites: [], rooms: [
    { chatroomId: 6, lastMessageId: 35 },
    { chatroomId: 2, lastMessageId: 20 },
  ] })
  const { auth } = setup()
  const rooms = useRoomStore()
  await login(auth)
  const pending = rooms.load()
  await sockets[0].options.onRoomEvent({ type: 'WORKSPACE_MESSAGE_POSTED', chatroomId: 2, messageId: 40 })
  await pending
  await sockets[0].options.onRoomEvent({ type: 'WORKSPACE_MESSAGE_POSTED', chatroomId: 6, messageId: 30 })
  assert.deepEqual(rooms.rooms.map(room => room.chatroomId), [2, 6])
})

test('열어 둔 1:1 방의 새 메시지는 알리지 않고 안 읽음으로 세지 않는다', async () => {
  serve({ friends: [], received: [], invites: [], directChats: [MINJI_CHAT] })
  const { auth, notification } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  await direct.load()
  direct.viewing = 20
  await sockets[0].options.onRoomEvent(dm(61, '보고 있어'))
  assert.equal(direct.chats[0].unreadCount, 0)
  assert.equal(direct.chats[0].lastMessage.content, '보고 있어')
  assert.equal(notification.toast, null)
})

test('방을 열어 마지막 메시지를 보면 읽음 처리하고, 다른 탭에서 읽으면 수를 맞춘다', async () => {
  serve({ friends: [], received: [], invites: [], directChats: [{ ...MINJI_CHAT, lastMessage: { messageId: 70, senderUserId: 12 }, unreadCount: 3 }] })
  const { auth } = setup()
  const direct = useDirectChatStore()
  await login(auth)
  await direct.load()
  await direct.seen(20, { messageId: 70, senderUserId: 12, content: '하이', at: '' })
  await direct.seen(20, { messageId: 70, senderUserId: 12, content: '하이', at: '' })
  assert.deepEqual(server.reads, [{ chatroomId: 20, messageId: 70 }], '같은 메시지는 한 번만 읽음 처리')
  assert.equal(direct.chats[0].unreadCount, 0)
  // 내가 보낸 메시지는 읽음 처리하지 않는다.
  await direct.seen(20, { messageId: 71, senderUserId: JIHO.userId, content: '응', at: '' })
  assert.equal(server.reads.length, 1)
  assert.equal(direct.chats[0].lastMessage.messageId, 71)
  // 다른 탭에서 읽은 결과
  await sockets[0].options.onRoomEvent(dm(72))
  assert.equal(direct.chats[0].unreadCount, 1)
  await sockets[0].options.onRoomEvent({ type: 'DIRECT_CHAT_READ', chatroomId: 20, messageId: 72, unreadCount: 0 })
  assert.equal(direct.chats[0].unreadCount, 0)
})

test('방 토픽 구독은 연결된 뒤에 하고, 다시 연결되면 다시 구독해 목록을 다시 부른다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, notification } = setup()
  await login(auth)
  const subs = []
  sockets[0].subscribe = (dest, cb) => {
    const sub = { dest, cb, active: true }
    subs.push(sub)
    return () => (sub.active = false)
  }
  let reloads = 0
  const got = []
  const stop = notification.watchTopic('/topic/chatroom/3/presence', e => got.push(e), () => reloads++)
  assert.equal(subs.length, 0, '연결 전에는 구독하지 않는다')
  sockets[0].options.onConnect()
  assert.equal(subs.length, 1)
  assert.equal(reloads, 1)
  subs[0].cb({ type: 'PRESENCE_CHANGED' })
  assert.equal(got.length, 1)
  sockets[0].options.onConnect() // 재연결
  assert.equal(subs.length, 2)
  assert.equal(reloads, 2)
  stop()
  assert.equal(subs[1].active, false)
})

const SEOYUN = { userId: 23, loginId: 'seoyun', nickname: '서윤', online: false, lastSeenAt: '2026-12-23T01:00:00Z' }
const presence = (online, lastSeenAt = null, userId = 23) => ({ type: 'FRIEND_PRESENCE_CHANGED', userId, online, lastSeenAt })

test('친구 접속 알림은 목록을 다시 부르거나 토스트를 띄우지 않고 그 친구만 고친다', async () => {
  const minjun = { userId: 3, loginId: 'minjun', nickname: '민준', online: true, lastSeenAt: null }
  serve({ friends: [SEOYUN, minjun], received: [], invites: [] })
  const { auth, friend, notification } = setup()
  await login(auth)
  await friend.load()
  gets.length = 0
  await sockets[0].options.onFriendEvent(presence(true))
  assert.deepEqual(friend.friends, [{ ...SEOYUN, online: true, lastSeenAt: null }, minjun])
  await sockets[0].options.onFriendEvent(presence(false, '2026-12-23T05:20:00Z'))
  assert.deepEqual(friend.friends[0], { ...SEOYUN, online: false, lastSeenAt: '2026-12-23T05:20:00Z' })
  await sockets[0].options.onFriendEvent(presence(true, null, 999)) // 목록에 없는 사람
  assert.equal(friend.friends.length, 2)
  assert.deepEqual(gets, [])
  assert.equal(notification.toast, null)
})

test('목록을 불러오는 동안 받은 접속 변경이 옛 응답에 덮이지 않는다', async () => {
  serve({ friends: [SEOYUN], received: [], invites: [] })
  const { auth, friend } = setup()
  await login(auth)
  const loading = friend.load()
  await sockets[0].options.onFriendEvent(presence(true))
  await loading
  assert.equal(friend.friends[0].online, true)
})

test('연결이 끊기면 접속 상태를 믿지 않고, 다시 연결돼 목록을 새로 받으면 최신 상태로 돌아온다', async () => {
  serve({ friends: [{ ...SEOYUN, online: true, lastSeenAt: null }], received: [], invites: [] })
  const { auth, friend, notification } = setup()
  await login(auth)
  sockets[0].options.onConnect()
  await settle()
  assert.equal(friend.presenceStale, false)

  sockets[0].options.onDisconnect()
  assert.equal(notification.connected, false)
  assert.equal(friend.presenceStale, true)
  await friend.load() // 끊긴 채로 불러온 목록은 곧 낡으므로 아직 믿지 않는다
  assert.equal(friend.presenceStale, true)

  server.friends = [SEOYUN] // 끊긴 사이에 나갔다
  sockets[0].options.onConnect()
  await settle()
  assert.equal(friend.presenceStale, false)
  assert.equal(friend.friends[0].online, false)
})

test('로그아웃하면서 닫은 연결의 끊김 알림은 다음 계정에 영향을 주지 않는다', async () => {
  serve({ friends: [], received: [], invites: [] })
  const { auth, friend, notification } = setup()
  await login(auth, 'jwt-1')
  await login(auth, 'jwt-2')
  sockets[1].options.onConnect()
  await settle()
  sockets[0].options.onDisconnect()
  assert.equal(notification.connected, true)
  assert.equal(friend.presenceStale, false)
})
