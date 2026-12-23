import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { displayNickname } from '../app/nickname.js'
import { listDirectChats, openDirectChat, readDirectChat } from './api.js'

export const directChatLocation = id => ({ name: 'direct-chat', params: { id } })
export const directChatName = chat => (chat.nickname == null ? '탈퇴한 사용자' : displayNickname(chat.nickname, chat.loginId))

// 사이드바 순서 (back docs/direct-chat.md): 마지막 메시지가 최근인 방이 위, 메시지가 없는 방은 맨 뒤에 방 번호 내림차순
export function sortChats(chats) {
  return [...chats].sort((a, b) =>
    (b.lastMessage?.messageId ?? -1) - (a.lastMessage?.messageId ?? -1) || b.chatroomId - a.chatroomId)
}

export const useDirectChatStore = defineStore('directChat', () => {
  const auth = useAuthStore()
  const chats = ref([])
  const conversations = computed(() => chats.value.filter(chat => chat.lastMessage))
  const loaded = ref(false)
  const viewing = ref(null) // 지금 열어 둔 1:1 방. 그 방의 새 메시지는 안 읽음으로 세지 않는다.
  const readUpTo = new Map() // 방 → 읽음 처리를 보낸 마지막 메시지 ID
  let request = 0
  let applied = 0

  watch(() => auth.token, () => {
    readUpTo.clear()
    viewing.value = null
    chats.value = []
    loaded.value = false
    applied = ++request
  }, { flush: 'sync' })

  async function load() {
    const token = auth.token
    const version = ++request
    const result = await listDirectChats(token)
    if (version < applied) return
    applied = version
    // 채팅을 여는 요청과 목록 조회가 겹쳐도 방금 열린 방을 유지합니다.
    const byId = new Map(chats.value.map(chat => [chat.chatroomId, chat]))
    for (const chat of result) {
      const known = byId.get(chat.chatroomId)
      if ((known?.lastMessage?.messageId ?? 0) > (chat.lastMessage?.messageId ?? 0)) {
        byId.set(chat.chatroomId, { ...chat, lastMessage: known.lastMessage, unreadCount: known.unreadCount })
      } else {
        byId.set(chat.chatroomId, chat)
      }
    }
    chats.value = sortChats([...byId.values()])
    loaded.value = true
  }

  function update(chatroomId, change) {
    chats.value = sortChats(chats.value.map(chat => (chat.chatroomId === chatroomId ? { ...chat, ...change(chat) } : chat)))
  }

  // 개인 알림 DIRECT_MESSAGE_RECEIVED. 모르는 방이면 목록을 다시 불러온다. 같은 메시지는 한 번만 센다.
  // 처리했으면 그 방을 돌려준다(알림 문구에 이름을 쓰려고). 이미 본 메시지면 null
  async function receive(event) {
    let chat = chats.value.find(item => item.chatroomId === event.chatroomId)
    if (!chat) {
      await load()
      return chats.value.find(item => item.chatroomId === event.chatroomId) ?? null
    }
    if ((chat.lastMessage?.messageId ?? 0) >= event.messageId) return null
    const message = { messageId: event.messageId, content: event.content, senderUserId: event.senderUserId, at: event.at }
    const read = viewing.value === event.chatroomId || event.type === 'DIRECT_MESSAGE_SENT'
    update(event.chatroomId, item => ({ lastMessage: message, unreadCount: (item.unreadCount ?? 0) + (read ? 0 : 1) }))
    return chat
  }

  // 개인 알림 DIRECT_CHAT_READ: 내 다른 탭이나 기기에서 읽었다.
  function readElsewhere(event) {
    readUpTo.set(event.chatroomId, Math.max(readUpTo.get(event.chatroomId) ?? 0, event.messageId))
    update(event.chatroomId, () => ({ unreadCount: event.unreadCount }))
  }

  // 열어 둔 방에서 본 마지막 메시지. 내가 보낸 것도 사이드바 순서에 반영하고, 안 읽은 게 있으면 읽음 처리한다.
  async function seen(chatroomId, message) {
    const chat = chats.value.find(item => item.chatroomId === chatroomId)
    if (!chat || !message) return
    if ((chat.lastMessage?.messageId ?? 0) < message.messageId) update(chatroomId, () => ({ lastMessage: message }))
    if ((readUpTo.get(chatroomId) ?? 0) >= message.messageId) return
    // 내가 보낸 메시지는 안 읽음에 들지 않는다. 남은 안 읽음이 없으면 보낼 필요가 없다.
    if (message.senderUserId === auth.user?.userId && !chat.unreadCount) return
    readUpTo.set(chatroomId, message.messageId)
    const token = auth.token
    const result = await readDirectChat(token, chatroomId, message.messageId)
    if (token === auth.token) update(chatroomId, () => ({ unreadCount: result.unreadCount }))
  }

  const unreadTotal = () => chats.value.reduce((sum, chat) => sum + (chat.unreadCount ?? 0), 0)

  async function open(friendId) {
    const token = auth.token
    const chat = await openDirectChat(token, friendId)
    if (token !== auth.token) return
    const known = chats.value.find(item => item.chatroomId === chat.chatroomId)
    chats.value = sortChats([{ ...known, ...chat }, ...chats.value.filter(item => item.chatroomId !== chat.chatroomId)])
    return chat
  }

  return { chats, conversations, loaded, viewing, load, open, receive, readElsewhere, seen, unreadTotal }
})
