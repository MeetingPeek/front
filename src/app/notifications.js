import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { Client } from '@stomp/stompjs'
import { apiUrl } from '../http.js'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from '../friend/store.js'
import { useInviteStore } from '../chat/invites.js'
import { useDirectChatStore } from '../chat/direct.js'

// 로그인한 동안 열어 두는 개인 알림 연결. 어느 화면에 있든 친구 알림과 워크스페이스 초대 알림을 받습니다.
// 큐와 이벤트 형식은 back docs/friend.md, docs/chatroom-invites.md 기준입니다.
export const FRIEND_QUEUE = '/user/queue/friend-events'
export const ROOM_QUEUE = '/user/queue/chatroom-events'

export function openNotificationSocket({ token, onConnect, onFriendEvent, onRoomEvent }) {
  const url = new URL(apiUrl('/ws'), location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const client = new Client({
    brokerURL: url.href,
    connectHeaders: { Authorization: 'Bearer ' + token },
    connectionTimeout: 8000,
    reconnectDelay: 3000,
    onConnect() {
      client.subscribe(FRIEND_QUEUE, frame => onFriendEvent(JSON.parse(frame.body)))
      client.subscribe(ROOM_QUEUE, frame => onRoomEvent(JSON.parse(frame.body)))
      onConnect()
    },
    // 토큰이 만료되거나 폐기되면 다시 붙어도 소용없어서 연결을 끝냅니다. 다음 REST 요청의 401이 로그인 화면으로 보냅니다.
    onStompError(frame) {
      const details = (frame.headers.message ?? '') + ' ' + frame.body
      if (/\b(?:CHAT_UNAUTHORIZED|UNAUTHORIZED)\b/.test(details)) void client.deactivate({ force: true })
    },
  })
  client.activate()
  return { close: () => client.deactivate({ force: true }) }
}

// 친구 알림 문구. 수락 알림에는 이름이 없어서, 다시 불러온 친구 목록에서 상대를 찾습니다.
export function friendToast(event, friends = []) {
  if (event.type === 'FRIEND_REQUEST_RECEIVED') return `${event.nickname}님이 친구 요청을 보냈어요`
  if (event.type === 'FRIEND_REQUEST_ACCEPTED') {
    const who = friends.find(f => f.userId === event.receiverUserId)
    return who ? `${who.nickname}님이 친구 요청을 수락했어요` : '친구 요청이 수락됐어요'
  }
  if (event.type === 'FRIEND_REQUEST_REJECTED') return '보낸 친구 요청이 거절됐어요'
  return ''
}

// 초대 알림에는 워크스페이스 이름이 없어서, 다시 불러온 받은 초대 목록에서 찾습니다.
export function inviteToast(event, received = []) {
  const invite = received.find(i => i.inviteToken === event.inviteToken)
  return invite ? `${invite.nickname}님이 '${invite.name}' 워크스페이스에 초대했어요` : '워크스페이스 초대를 받았어요'
}

export const useNotificationStore = defineStore('notification', () => {
  const auth = useAuthStore()
  const friend = useFriendStore()
  const invites = useInviteStore()
  const direct = useDirectChatStore()
  const toast = ref(null) // { text, key }
  const connected = ref(false)
  const listeners = new Set()
  let socket = null
  let toastTimer
  let toastKey = 0

  // 친구 화면에 모이는 것들: 받은 친구 요청과 받은 워크스페이스 초대
  const badgeCount = computed(() => friend.requestCount + invites.count)

  function showToast(text) {
    if (!text) return
    clearTimeout(toastTimer)
    toast.value = { text, key: ++toastKey }
    toastTimer = setTimeout(() => (toast.value = null), 2600)
  }

  // 연결될 때마다(재연결 포함) 놓친 알림이 있을 수 있어 두 목록을 다시 불러옵니다.
  function refreshAll() {
    friend.load().catch(() => {})
    invites.load().catch(() => {})
    direct.load().catch(() => {})
  }

  async function onFriendEvent(event) {
    await friend.load().catch(() => {})
    showToast(friendToast(event, friend.friends))
  }

  async function onRoomEvent(event) {
    if (event.type === 'DIRECT_CHAT_OPENED') {
      await direct.load().catch(() => {})
      return
    }
    if (event.type === 'INVITE_RECEIVED') {
      await invites.load().catch(() => {})
      showToast(inviteToast(event, invites.received))
    } else if (event.type === 'MEMBER_JOINED') {
      // 초대한 친구가 들어오면 더는 대기 중이 아닙니다.
      invites.clearPending(event.chatroomId, event.userId)
    } else if (event.type === 'INVITE_REJECTED') {
      // 초대받은 친구가 거절하면 다시 초대할 수 있게 대기 중 표시를 풉니다.
      invites.clearPending(event.chatroomId, event.receiverUserId)
    }
    for (const listener of listeners) listener(event)
  }

  // 워크스페이스 화면처럼 방 알림(MEMBER_JOINED 등)에 반응하고 싶은 곳이 씁니다. 해제 함수를 돌려줍니다.
  function onRoom(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function close() {
    socket?.close()
    socket = null
    connected.value = false
  }

  // 앱 시작 때 한 번 부릅니다. 로그인하면 열고, 로그아웃하거나 계정이 바뀌면 닫습니다.
  function start(connect = openNotificationSocket) {
    return watch(() => (auth.isLoggedIn ? auth.token : null), token => {
      close()
      if (!token) return
      socket = connect({
        token,
        onConnect() {
          connected.value = true
          refreshAll()
        },
        onFriendEvent,
        onRoomEvent,
      })
    }, { immediate: true })
  }

  return { toast, connected, badgeCount, showToast, onRoom, start, close, onFriendEvent, onRoomEvent }
})
