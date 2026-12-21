<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChatIcon from '../chat/ChatIcon.vue'
import MeetingReplay from '../replay/MeetingReplay.vue'
import { parseSeq, useMeetingReplay } from '../replay/meetingReplay.js'
import { getMeeting } from './api.js'
import './meeting.css'

const props = defineProps({
  roomId: { type: Number, required: true },
  meetingId: { type: Number, required: true },
  userId: { type: Number, required: true },
  token: { type: String, required: true },
  // 복기 타임라인에 "지호 메모 추가"처럼 이름을 붙일 때 쓴다.
  members: { type: Array, default: () => [] },
})
const emit = defineEmits(['expired', 'workspace-changed'])
const CanvasView = defineAsyncComponent(() => import('../canvas/CanvasView.vue'))
const route = useRoute()
const router = useRouter()
const meeting = ref(null)
const loading = ref(true)
const error = ref(null)
const canvas = ref(null)
// 복기는 회의 화면 안의 상태다. 실시간 보드(CanvasView)는 복기 중에도 뒤에서 계속 맞춘다.
const replay = useMeetingReplay(props.meetingId)
const ready = computed(() => meeting.value && !loading.value && !error.value)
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

// AI 캐치업 근거 링크처럼 ?seq=12로 들어오면 그 순번 시점의 복기를 바로 연다.
watch(() => route.query.seq, value => {
  const seq = parseSeq(value)
  if (seq != null) void replay.open(seq)
}, { immediate: true })

watch(() => replay.error, failure => {
  if (failure?.status === 401) emit('expired')
})

function toggleReplay() {
  if (replay.active) backToLive()
  else void replay.open()
}

// 복기를 닫고 실시간 보드로 돌아간다. 근거 링크로 들어왔으면 새로고침 때 다시 열리지 않게 ?seq를 지운다.
function backToLive() {
  replay.close()
  if (route.query.seq != null) {
    const { seq, ...query } = route.query
    void router.replace({ query })
  }
}

// 과거 요소를 현재 보드에 새로 만들고 현재 보드로 돌아온다(F-018).
function restore(element) {
  if (!canvas.value) return
  canvas.value.restore(element)
  backToLive()
}

onMounted(load)
onBeforeUnmount(() => {
  active = false
  replay.close()
})
</script>

<template>
  <section class="meeting-board" aria-label="회의 보드">
    <header class="meeting-board-heading">
      <RouterLink :to="{ name: 'workspace-chat', params: { id: roomId } }" class="chat-quiet">
        <ChatIcon name="back" />회의 목록
      </RouterLink>
      <h2 v-if="meeting">{{ meeting.title }}</h2>
      <button v-if="ready" type="button" class="chat-outline replay-toggle" :class="{ 'replay-on': replay.active }"
        :aria-pressed="replay.active" title="회의 기록을 시간순으로 다시 보기" @click="toggleReplay">
        <ChatIcon name="board" />{{ replay.active ? '복기 닫기' : '복기' }}
      </button>
    </header>
    <div v-if="loading" class="meeting-board-status" role="status">회의를 불러오는 중…</div>
    <div v-else-if="error" class="meeting-board-status">
      <p class="dialog-error" role="alert">{{ error.message }}</p>
      <button v-if="error.status !== 404" type="button" class="chat-outline" @click="load">다시 불러오기</button>
    </div>
    <section v-else-if="meeting" class="workspace-canvas" aria-label="캔버스">
      <!-- 복기 중에도 실시간 보드는 내리지 않고 숨기기만 한다. 돌아오면 그대로 이어서 편집한다. -->
      <div v-show="!replay.active" class="meeting-live">
        <CanvasView ref="canvas" :workspace-id="roomId" :meeting-id="meeting.meetingId" :user-id="userId" :paused="replay.active" />
      </div>
      <MeetingReplay v-if="replay.active" :meeting-id="meeting.meetingId" :user-id="userId" :members="members"
        @back="backToLive" @restore="restore" />
    </section>
  </section>
  <slot v-if="ready" name="chat" :meeting="meeting" />
</template>
