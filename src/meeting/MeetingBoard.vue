<script setup>
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import ChatIcon from '../chat/ChatIcon.vue'
import { getMeeting } from './api.js'
import './meeting.css'

const props = defineProps({
  roomId: { type: Number, required: true },
  meetingId: { type: Number, required: true },
  userId: { type: Number, required: true },
  token: { type: String, required: true },
})
const emit = defineEmits(['expired', 'workspace-changed'])
const CanvasView = defineAsyncComponent(() => import('../canvas/CanvasView.vue'))
const meeting = ref(null)
const loading = ref(true)
const error = ref(null)
let active = true

async function load() {
  loading.value = true
  error.value = null
  try {
    const data = await getMeeting(props.token, props.roomId, props.meetingId)
    if (active) meeting.value = data
  } catch (failure) {
    if (!active) return
    if (failure.status === 401) emit('expired')
    else error.value = failure
    if (['WORKSPACE_ACCESS_DENIED', 'WORKSPACE_NOT_FOUND'].includes(failure.code)) emit('workspace-changed')
  } finally {
    if (active) loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => { active = false })
</script>

<template>
  <section class="meeting-board" aria-label="회의 보드">
    <header class="meeting-board-heading">
      <RouterLink :to="{ name: 'workspace-chat', params: { id: roomId } }" class="chat-quiet">
        <ChatIcon name="back" />회의 목록
      </RouterLink>
      <h2 v-if="meeting">{{ meeting.title }}</h2>
    </header>
    <div v-if="loading" class="meeting-board-status" role="status">회의를 불러오는 중…</div>
    <div v-else-if="error" class="meeting-board-status">
      <p class="dialog-error" role="alert">{{ error.message }}</p>
      <button v-if="error.status !== 404" type="button" class="chat-outline" @click="load">다시 불러오기</button>
    </div>
    <section v-else-if="meeting" class="workspace-canvas" aria-label="캔버스">
      <CanvasView :workspace-id="roomId" :meeting-id="meeting.meetingId" :user-id="userId" />
    </section>
  </section>
  <slot v-if="meeting && !loading && !error" name="chat" :meeting="meeting" />
</template>
