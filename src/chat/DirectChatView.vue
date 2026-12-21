<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '../app/AppShell.vue'
import { useAuthStore } from '../auth/store.js'
import ChatPanel from './ChatPanel.vue'
import { directChatName, useDirectChatStore } from './direct.js'
import './chat.css'

const auth = useAuthStore()
const direct = useDirectChatStore()
const route = useRoute()
const router = useRouter()
const roomId = computed(() => Number(route.params.id))
const chat = computed(() => direct.chats.find(item => item.chatroomId === roomId.value))
const members = computed(() => chat.value ? [{ ...chat.value, nickname: directChatName(chat.value) }] : [])
const loading = ref(false)
const error = ref('')
const unavailable = ref(false)
let request = 0

function expire() {
  auth.clear()
  void router.replace({ name: 'login', query: { redirect: route.fullPath } })
}

async function load() {
  const version = ++request
  unavailable.value = false
  error.value = ''
  if (chat.value) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    await direct.load()
  } catch (err) {
    if (version !== request) return
    if (err.status === 401) expire()
    else error.value = err.message
  } finally {
    if (version === request) loading.value = false
  }
}

watch(roomId, load, { immediate: true })

// 이 방을 보고 있는 동안은 새 메시지를 안 읽음으로 세지 않고, 화면에 보이면 읽음 처리한다.
watch(roomId, id => (direct.viewing = id), { immediate: true })
let latest = null
function markRead() {
  if (!latest || document.visibilityState !== 'visible') return
  direct.seen(roomId.value, latest).catch(err => {
    if (err.status === 401) expire()
  })
}
function onLatest(message) {
  latest = message
  markRead()
}
watch(roomId, () => (latest = null))
// 다른 탭에 있다가 돌아오면 그때 읽음 처리한다.
onMounted(() => document.addEventListener('visibilitychange', markRead))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', markRead)
  if (direct.viewing === roomId.value) direct.viewing = null
})
</script>

<template>
  <AppShell>
    <div class="chat-app direct-chat">
      <ChatPanel v-if="chat && !unavailable && auth.user" :key="roomId" :room-id="roomId"
        :title="`${directChatName(chat)}님과 1:1 채팅`" :token="auth.token" :user="auth.user" :members="members"
        @expired="expire" @room-unavailable="unavailable = true" @latest="onLatest" />
      <div v-else class="workspace-empty">
        <p v-if="loading" role="status">1:1 채팅을 불러오는 중…</p>
        <template v-else-if="error">
          <p role="alert">{{ error }}</p>
          <button type="button" class="chat-outline" @click="load">다시 불러오기</button>
        </template>
        <template v-else>
          <p role="status">채팅을 찾을 수 없어요.</p>
          <RouterLink class="chat-outline" :to="{ name: 'friends' }">친구 목록으로</RouterLink>
        </template>
      </div>
    </div>
  </AppShell>
</template>
