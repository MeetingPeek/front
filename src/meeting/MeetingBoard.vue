<script setup>
// 회의 화면. prototype-site의 board()와 같다: 위에 "워크스페이스 / 회의 제목"과 멤버, 아래에 캔버스.
// 복기 타임라인과 읽기 전용 과거 보드는 캔버스(CanvasView) 안에 있다. 여기서는 회의 이벤트를 처음 불러오고
// AI 캐치업 근거 링크처럼 ?seq=12로 들어오면 그 시점을 연다.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChatIcon from '../chat/ChatIcon.vue'
import { parseSeq, useMeetingReplay } from '../replay/meetingReplay.js'
import { usePeek } from '../peek/store.js'
import { useMeetingParticipants } from '../canvas/participants.js'
import AgentAvatar from '../agent/AgentAvatar.vue'
import { nicknameInitials } from '../app/nickname.js'
import { agentName, stackAgents } from '../agent/agents.js'
import { useMeetingAgents } from '../agent/store.js'
import { narrow } from '../app/narrow.js'
import PeekAvatar from '../chat/PeekAvatar.vue'
import { getMeeting, saveMeetingMinutes } from './api.js'
import { useMeetingTabs } from './meetingTabs.js'
import './meeting.css'

const props = defineProps({
  roomId: { type: Number, required: true },
  roomName: { type: String, default: '' },
  meetingId: { type: Number, required: true },
  userId: { type: Number, required: true },
  token: { type: String, required: true },
  members: { type: Array, default: () => [] },
  shareText: { type: Function, required: true },
})
provide('shareMeetingText', props.shareText)
const emit = defineEmits(['expired', 'workspace-changed', 'invite'])
const CanvasView = defineAsyncComponent(() => import('../canvas/CanvasView.vue'))
const route = useRoute()
const router = useRouter()
const meeting = ref(null)
const loading = ref(true)
const error = ref(null)
const replay = useMeetingReplay(props.meetingId)
const peek = usePeek(props.meetingId)
const ready = computed(() => meeting.value && !loading.value && !error.value)
// 휴대폰에서는 보드, 채팅, 피크 중 하나만 크게 보여 준다(meetingTabs.js). 넓은 화면에서는 tab이 null이다.
const { tab, pick, unread } = useMeetingTabs({ replay, peek, userId: props.userId, narrow })
provide('meetingMinutes', {
  saved: computed(() => meeting.value?.minutes),
  async save(content) {
    await saveMeetingMinutes(props.token, props.roomId, props.meetingId, content)
    meeting.value.minutes = content
  },
})
// 헤더의 멤버 얼굴은 세 명까지. 프로토타입처럼 지금 회의에 접속한 사람을 앞에 세우고 초록 점을 붙인다.
const participants = useMeetingParticipants(props.meetingId)
const isOn = m => participants.isOnline(m.userId)
const faces = computed(() => [...props.members].sort((a, b) => isOn(b) - isOn(a)).slice(0, 3))
const onlineCount = computed(() => props.members.filter(isOn).length)
// 참여 중인 AI 에이전트. 사람들 왼쪽에 네모난 아바타로 겹쳐 놓는다.
const agents = useMeetingAgents(props.meetingId)
const agentStack = computed(() => stackAgents(agents.joined))
const membersLabel = computed(() => `멤버 초대, 지금 ${onlineCount.value}명 접속 중`
  + (agents.joined.length ? `, AI 에이전트 ${agents.joined.length}개 참여 중` : ''))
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

// 본 위치는 들어온 순간의 값을 먼저 읽어 캐치업 기준으로 잡아 둔 뒤, 실시간 보드가 화면에 보일 때만 갱신한다.
void peek.enter()
const onSeen = () => { if (document.visibilityState === 'visible') peek.markSeen() }
watch(() => [replay.total, replay.active, replay.loaded, peek.base], onSeen)

// 회의 목록의 "못 본 변경"으로 들어오면(?peek=catch-up) 캐치업을 바로 연다. 새로고침 때 다시 열리지 않게 주소에서는 지운다.
watch(() => route.query.peek, value => {
  if (value !== 'catch-up') return
  peek.show(value)
  const { peek: _, ...query } = route.query
  void router.replace({ query })
}, { immediate: true })

// ?seq=12로 들어오면 그 순번 시점 보드를 연다. 없으면 회의 이벤트만 받아 둔다(타임라인 "N/N · 현재").
watch(() => route.query.seq, value => {
  const seq = parseSeq(value)
  if (seq != null) void replay.open(seq)
  else if (!replay.loaded && !replay.loading) void replay.load()
}, { immediate: true })

// 근거 링크로 들어왔다가 현재로 돌아오면 새로고침 때 다시 열리지 않게 ?seq를 지운다.
watch(() => replay.active, on => {
  if (on || route.query.seq == null) return
  const { seq, from, ...query } = route.query
  void router.replace({ query })
})

watch(() => replay.error, failure => {
  if (failure?.status === 401) emit('expired')
})

watch(() => peek.expired, on => { if (on) emit('expired') })

onMounted(() => {
  document.addEventListener('visibilitychange', onSeen)
  void load()
  // 에이전트 목록을 못 받아도 회의는 그대로 쓴다.
  agents.start().catch(failure => { if (active && failure.status === 401) emit('expired') })
})
onBeforeUnmount(() => {
  active = false
  document.removeEventListener('visibilitychange', onSeen)
  peek.leave()
  replay.reset()
  participants.reset()
  agents.reset()
})
</script>

<template>
  <section class="meeting-board" :class="tab && ['meeting-tabbed', 'tab-' + tab]" aria-label="회의 보드">
    <header class="meeting-board-heading">
      <RouterLink :to="{ name: 'workspace-chat', params: { id: roomId } }" class="meeting-crumb" title="회의 목록으로">
        <ChatIcon name="back" />{{ roomName || '회의 목록' }}
      </RouterLink>
      <span class="meeting-crumb-slash" aria-hidden="true">/</span>
      <h2 v-if="meeting">{{ meeting.title }}</h2>
      <span class="meeting-grow" />
      <button type="button" class="meeting-members" :aria-label="membersLabel" title="멤버 초대" @click="emit('invite')">
        <AgentAvatar v-for="agent in agentStack.shown" :key="'agent-' + agent.inviteId" :service="agent.serviceName" :title="agentName(agent)" />
        <span v-if="agentStack.rest.length" class="agent-avatar more" :title="agentStack.rest.map(agentName).join(', ')" aria-hidden="true">+{{ agentStack.rest.length }}</span>
        <span v-for="m in faces" :key="m.userId" class="chat-avatar"
          :class="{ 'avatar-you': m.userId === userId, on: isOn(m), off: !isOn(m) }"
          :title="`${m.nickname} · ${isOn(m) ? '접속 중' : '오프라인'}`" aria-hidden="true">
          {{ nicknameInitials(m.nickname) }}
        </span>
        <ChatIcon name="plus" />
      </button>
    </header>
    <div v-if="loading" class="meeting-board-status" role="status">회의를 불러오는 중…</div>
    <div v-else-if="error" class="meeting-board-status">
      <p class="dialog-error" role="alert">{{ error.message }}</p>
      <button v-if="error.status !== 404" type="button" class="chat-outline" @click="load">다시 불러오기</button>
    </div>
    <section v-else-if="meeting" class="workspace-canvas" aria-label="캔버스">
      <CanvasView :workspace-id="roomId" :meeting-id="meeting.meetingId" :user-id="userId" :members="members" :mini="tab === 'chat' || tab === 'peek'" />
      <!-- 채팅 탭과 피크 탭 위의 작은 보드: 메시지를 누르면 당시 보드가 여기 보이고, 누르면 보드 탭으로 간다. -->
      <button v-if="tab === 'chat' || tab === 'peek'" type="button" class="mini-board-open" aria-label="보드 크게 보기" @click="pick('board')" />
    </section>
  </section>
  <slot v-if="ready" name="chat" :meeting="meeting" :stowed="tab === 'board' || tab === 'peek'" />
  <nav v-if="ready && tab" class="meeting-tabs" aria-label="회의 화면 전환">
    <button type="button" :aria-pressed="tab === 'board'" @click="pick('board')"><ChatIcon name="board" />보드</button>
    <button type="button" :aria-pressed="tab === 'chat'" :aria-label="unread ? `채팅, 새 메시지 ${unread}개` : null" @click="pick('chat')">
      <ChatIcon name="chat" />채팅<span v-if="unread" class="meeting-tab-badge" aria-hidden="true">{{ unread > 99 ? '99+' : unread }}</span>
    </button>
    <button type="button" :aria-pressed="tab === 'peek'" :aria-label="peek.calling ? `피크, 못 본 변경 ${peek.missed.length}개` : null" @click="pick('peek')">
      <PeekAvatar />피크<span v-if="peek.calling" class="meeting-tab-badge dot" aria-hidden="true" />
    </button>
  </nav>
</template>
