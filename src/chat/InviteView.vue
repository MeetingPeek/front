<script setup>
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { acceptInvite, previewInvite } from './api.js'
import logo from '../logo.png'
import './chat.css'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const invite = ref(null)
const loading = ref(true)
const busy = ref(false)
const error = ref('')

function handleError(failure) {
  if (failure.status === 401) {
    auth.clear()
    void router.replace({ name: 'login', query: { redirect: route.fullPath } })
  } else error.value = failure.message
}

watch(() => route.params.token, async (token, _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  invite.value = null
  loading.value = true
  error.value = ''
  try {
    const preview = await previewInvite(auth.token, token)
    if (!cancelled) invite.value = preview
  } catch (failure) {
    if (!cancelled) handleError(failure)
  } finally {
    if (!cancelled) loading.value = false
  }
}, { immediate: true })

async function accept() {
  const token = route.params.token
  busy.value = true
  error.value = ''
  try {
    const result = await acceptInvite(auth.token, token)
    if (route.params.token === token) {
      await router.replace({ name: 'workspace-chat', params: { id: result.chatroomId } })
    }
  } catch (failure) {
    if (route.params.token === token) handleError(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="chat-app invite-page">
    <section class="invite-card">
      <img :src="logo" alt="MeetingPeek" width="64" height="64">
      <h1>워크스페이스 초대</h1>
      <p v-if="loading" role="status">초대를 확인하는 중…</p>
      <template v-else-if="invite">
        <p><b>{{ invite.room.name }}</b> 워크스페이스에 초대받았어요.</p>
        <button v-if="invite.status !== 'REJECTED'" type="button" class="chat-primary" :disabled="busy" @click="accept">
          {{ busy ? '참여하는 중…' : '참여하기' }}
        </button>
        <p v-else>이미 거절한 초대예요.</p>
      </template>
      <p v-if="error" class="dialog-error" role="alert">{{ error }}</p>
      <RouterLink :to="{ name: 'workspace-chat' }" class="chat-quiet">워크스페이스 목록</RouterLink>
    </section>
  </main>
</template>
