import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { listDirectChats, openDirectChat } from './api.js'

export const directChatLocation = id => ({ name: 'direct-chat', params: { id } })
export const directChatName = chat => chat.nickname ?? '탈퇴한 사용자'

export const useDirectChatStore = defineStore('directChat', () => {
  const auth = useAuthStore()
  const chats = ref([])
  const loaded = ref(false)
  let request = 0
  let applied = 0

  watch(() => auth.token, () => {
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
    for (const chat of result) byId.set(chat.chatroomId, chat)
    chats.value = [...byId.values()].sort((a, b) => b.chatroomId - a.chatroomId)
    loaded.value = true
  }

  async function open(friendId) {
    const token = auth.token
    const chat = await openDirectChat(token, friendId)
    if (token !== auth.token) return
    chats.value = [chat, ...chats.value.filter(item => item.chatroomId !== chat.chatroomId)]
      .sort((a, b) => b.chatroomId - a.chatroomId)
    return chat
  }

  return { chats, loaded, load, open }
})
