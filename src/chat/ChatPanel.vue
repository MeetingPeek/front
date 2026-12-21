<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { history } from './api.js'
import { getMeetingEvents } from '../meeting/api.js'
import { openChatSocket } from './socket.js'
import ChatIcon from './ChatIcon.vue'
import PlaneBuddy from './PlaneBuddy.vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'

const props = defineProps({
  title: { type: String, default: '공용 채팅' },
  roomId: { type: Number, required: true },
  meetingId: { type: Number, default: null },
  token: { type: String, required: true },
  user: { type: Object, required: true },
  members: { type: Array, required: true },
})
const emit = defineEmits(['expired', 'room-event', 'room-unavailable', 'latest'])
const messages = ref(new Map())
const draft = ref('')
const log = ref(null)
const connected = ref(false)
const loading = ref(true)
const loadingOlder = ref(false)
const nextBefore = ref(null)
const historyError = ref('')
const sendError = ref('')
const sending = ref(false)
const showLatest = ref(false)
let socket
let pending
let sendTimer
let closing = false
let syncVersion = 0
let historyLoaded = false
let lastMeetingSeq = 0
let latestMeetingSeq = 0
let syncingMeeting = false
const pendingSequences = new Set()

const isMeeting = computed(() => props.meetingId !== null)
// 회의 채팅이면 메시지를 눌러 그때 보드를 본다(F-015). 복기 위치에 맞는 메시지는 강조한다.
const replay = props.meetingId === null ? null : useMeetingReplay(props.meetingId)
const highlighted = computed(() => replay?.highlightSeq ?? null)
const openAt = message => replay?.open(message.seq)
// 과거 시점을 보는 중이면 그 뒤에 오간 메시지는 확실히 흐리게 하고, 첫 메시지 앞에 구분선을 둔다.
const isAfter = message => Boolean(replay?.active) && message.seq > replay.past
const firstAfter = computed(() => (replay?.active ? sorted.value.find(isAfter)?.seq ?? null : null))
const pastTime = computed(() => {
  const at = replay?.current?.at
  return at ? timeFormat.format(new Date(at)) : '시작'
})
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' })
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const memberNames = computed(() => new Map(props.members.map(member => [member.userId, member.nickname])))
const messageOrder = message => isMeeting.value ? message.seq : message.payload.messageId
const sorted = computed(() => [...messages.value.values()].sort((a, b) => messageOrder(a) - messageOrder(b)))
// 회의가 아닌 채팅에서 가장 최근 메시지를 알린다. 1:1 채팅 화면이 읽음 처리와 사이드바 순서에 쓴다.
watch(() => (isMeeting.value ? null : sorted.value.at(-1)), last => {
  if (!last) return
  emit('latest', { messageId: last.payload.messageId, content: last.payload.content, senderUserId: last.who, at: last.at })
})
const days = computed(() => {
  const groups = []
  for (const message of sorted.value) {
    const date = dateFormat.format(new Date(message.at))
    if (groups.at(-1)?.date !== date) groups.push({ date, messages: [] })
    groups.at(-1).messages.push(message)
  }
  return groups
})

function sender(id) {
  if (id === props.user.userId) return props.user.nickname
  if (id == null) return '탈퇴한 사용자'
  return memberNames.value.get(id) ?? '이전 멤버'
}

function merge(events) {
  // 회의 이벤트(채팅과 캔버스 변경 모두)는 복기 타임라인에도 이어 붙인다.
  if (replay) replay.ingest(events)
  for (const message of events) {
    if (isMeeting.value && message.seq > lastMeetingSeq) {
      pendingSequences.add(message.seq)
      latestMeetingSeq = Math.max(latestMeetingSeq, message.seq)
    }
    if (message.type !== 'CHAT') continue
    messages.value.set(messageOrder(message), message)
    if (matchesPending(message)) confirmSend()
  }
  while (pendingSequences.delete(lastMeetingSeq + 1)) lastMeetingSeq++
}

function nearBottom() {
  const el = log.value
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 72
}

async function jumpToLatest() {
  await nextTick()
  if (log.value) log.value.scrollTop = log.value.scrollHeight
  showLatest.value = false
}

function handleHistoryError(error) {
  if (error.status === 401) emit('expired')
  else if (error.status === 403 || error.status === 404) emit('room-unavailable')
  else historyError.value = error.message
}

async function syncHistory() {
  const version = ++syncVersion
  const latest = historyLoaded ? sorted.value.at(-1)?.payload.messageId : null
  const follow = nearBottom()
  loading.value = !messages.value.size
  historyError.value = ''
  try {
    if (isMeeting.value) {
      syncingMeeting = true
      let after = lastMeetingSeq
      let hasMore
      do {
        const latest = latestMeetingSeq
        const page = await getMeetingEvents(props.token, props.meetingId, after)
        if (closing || version !== syncVersion) return
        merge(page.items)
        after = Math.max(page.nextAfter, lastMeetingSeq)
        // A live event may expose a gap while the last HTTP page is in flight.
        hasMore = page.hasMore || (pendingSequences.size > 0 && latestMeetingSeq > latest)
      } while (hasMore)
    } else {
      let before = null
      do {
        const page = await history(props.token, props.roomId, before)
        if (closing || version !== syncVersion) return
        merge(page.messages)
        if (!latest) nextBefore.value = page.nextBefore
        historyLoaded = true
        before = page.nextBefore
      } while (latest && before != null && before > latest)
    }
    if (follow) void jumpToLatest()
  } catch (error) {
    if (!closing && version === syncVersion) handleHistoryError(error)
  } finally {
    if (version === syncVersion) {
      loading.value = false
      syncingMeeting = false
    }
  }
}

async function loadOlder() {
  if (loadingOlder.value || nextBefore.value == null) return
  loadingOlder.value = true
  historyError.value = ''
  try {
    const page = await history(props.token, props.roomId, nextBefore.value)
    if (closing) return
    const previousHeight = log.value.scrollHeight
    const previousTop = log.value.scrollTop
    merge(page.messages)
    nextBefore.value = page.nextBefore
    await nextTick()
    if (log.value) log.value.scrollTop = previousTop + log.value.scrollHeight - previousHeight
  } catch (error) {
    if (!closing) handleHistoryError(error)
  } finally {
    loadingOlder.value = false
  }
}

function stopSending(message) {
  clearTimeout(sendTimer)
  sending.value = false
  sendError.value = message
}

function matchesPending(event, clientMessageId = event.payload.clientMessageId) {
  return pending && event.who === props.user.userId && pending.clientMessageId === clientMessageId
}

function confirmSend() {
  if (draft.value.trim() === pending.content) draft.value = ''
  pending = undefined
  stopSending('')
}

function receive(event, acknowledgement = false, clientMessageId) {
  if (closing || (!isMeeting.value && event.type !== 'CHAT')) return
  const confirmed = event.type === 'CHAT' && matchesPending(event, clientMessageId)
  if (acknowledgement && !confirmed) return
  const isNew = event.type === 'CHAT' && !messages.value.has(messageOrder(event))
  const follow = nearBottom() || confirmed
  merge([event])
  if (confirmed && pending) confirmSend()
  if (pendingSequences.size && !syncingMeeting) void syncHistory()
  if (event.type === 'CHAT' && follow) void jumpToLatest()
  else if (isNew) showLatest.value = true
}

// 첫 메시지를 보내면 파란 친구가 들고 있던 종이비행기를 날려 보낸다 (프로토타입 launchPlane).
// 빈 화면은 메시지가 오면 사라지므로, 같은 그림을 화면 위에 복제해 날린다.
const planeScene = ref(null)
function launchPlane() {
  const scene = planeScene.value?.$el
  if (!scene || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const box = scene.getBoundingClientRect()
  const ghost = scene.cloneNode(true)
  Object.assign(ghost.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px' })
  ghost.classList.add('flying')
  document.querySelector('.chat-app')?.append(ghost)
  setTimeout(() => ghost.remove(), 720)
}

function send() {
  const content = draft.value.trim()
  if (!content || !connected.value || sending.value) return
  if (!messages.value.size) launchPlane()
  if (pending?.content !== content) {
    const id = globalThis.crypto.randomUUID?.() ?? Array.from(
      globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0'),
    ).join('')
    pending = { content, clientMessageId: id }
  }
  sendError.value = ''
  sending.value = true
  try {
    socket.send(pending)
    sendTimer = setTimeout(() => stopSending('전송을 확인하지 못했어요. 다시 전송해 주세요.'), 8000)
  } catch {
    stopSending('연결이 끊겼어요. 다시 연결되면 전송해 주세요.')
  }
}

function onEnter(event) {
  if (event.isComposing || event.keyCode === 229 || event.shiftKey) return
  event.preventDefault()
  send()
}

onMounted(() => {
  void syncHistory()
  socket = openChatSocket({
    token: props.token,
    roomId: props.roomId,
    meetingId: props.meetingId,
    onConnect() {
      if (closing) return
      connected.value = true
      void syncHistory()
    },
    onClose() {
      if (closing) return
      connected.value = false
      if (sending.value) stopSending('연결이 끊겼어요. 다시 연결되면 전송해 주세요.')
    },
    onMessage: receive,
    onError(error) {
      if (closing) return
      if (error.code === 'CHAT_UNAUTHORIZED') emit('expired')
      else if (['CHAT_ACCESS_DENIED', 'FORBIDDEN', 'NOT_FOUND'].includes(error.code)) {
        stopSending('채팅에 접근할 수 없어요.')
        emit('room-unavailable')
      }
      else stopSending(error.message)
    },
    onRoomEvent(event) {
      if (!closing) emit('room-event', event)
    },
  })
})

// 타임라인을 움직이면 강조된 메시지가 보이도록 채팅을 따라 내린다.
watch(highlighted, async seq => {
  if (seq == null) return
  await nextTick()
  log.value?.querySelector(`[data-seq="${seq}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})

onBeforeUnmount(() => {
  closing = true
  clearTimeout(sendTimer)
  void socket?.close()
})
</script>

<template>
  <section class="conversation-panel" :class="{ ready: draft.trim() }" :aria-label="title">
    <header class="conversation-heading">
      <h2><ChatIcon name="chat" />{{ title }}</h2>
      <span v-if="!connected" class="connection-status" role="status">연결 중…</span>
    </header>

    <div ref="log" class="conversation-log" @scroll="nearBottom() && (showLatest = false)">
      <p v-if="loading" class="conversation-empty" role="status">메시지를 불러오는 중…</p>
      <div v-else-if="!messages.size && !historyError" class="conversation-empty vignette">
        <PlaneBuddy ref="planeScene" />
        <h3>첫 메시지를 보내 보세요.</h3>
      </div>
      <div v-if="nextBefore != null" class="older-messages">
        <button type="button" class="chat-outline" :disabled="loadingOlder" @click="loadOlder">
          {{ loadingOlder ? '불러오는 중…' : '이전 메시지 보기' }}
        </button>
      </div>
      <div v-if="historyError" class="history-error">
        <p role="alert">{{ historyError }}</p>
        <button v-if="nextBefore == null" type="button" class="chat-outline" @click="syncHistory">다시 불러오기</button>
      </div>

      <section v-for="day in days" :key="day.date" :aria-label="day.date">
        <div class="conversation-date">{{ day.date === dateFormat.format(new Date()) ? '오늘' : day.date }}</div>
        <template v-for="message in day.messages" :key="message.payload.messageId">
        <div v-if="firstAfter !== null && firstAfter === message.seq" class="replay-divider" role="separator">{{ pastTime }} 이후 대화</div>
        <div class="conversation-message"
          :class="{ 'message-mine': message.who === user.userId, 'message-focus': highlighted !== null && highlighted === message.seq, 'message-after': isAfter(message) }"
          :data-seq="isMeeting ? message.seq : null">
          <span v-if="message.who !== user.userId" class="chat-avatar" aria-hidden="true">{{ sender(message.who).slice(-2) }}</span>
          <div class="message-content">
            <div class="message-byline">
              <b>{{ sender(message.who) }}</b>
              <time :datetime="message.at">{{ timeFormat.format(new Date(message.at)) }}</time>
            </div>
            <button v-if="replay" type="button" class="message-bubble message-replay"
              :aria-current="highlighted === message.seq ? 'true' : null"
              :title="timeFormat.format(new Date(message.at)) + ' 당시 보드 보기'"
              :aria-label="`${message.payload.content} (${timeFormat.format(new Date(message.at))} 당시 보드 보기)`"
              @click="openAt(message)">{{ message.payload.content }}</button>
            <p v-else class="message-bubble">{{ message.payload.content }}</p>
          </div>
        </div>
        </template>
      </section>
    </div>

    <button v-if="showLatest" type="button" class="chat-outline latest-message" @click="jumpToLatest">최신 메시지 보기</button>
    <p v-if="replay" class="replay-hint">메시지를 누르면 당시 보드가 열려요</p>
    <p v-if="sendError" class="send-error" role="alert">{{ sendError }}</p>
    <form class="conversation-composer" @submit.prevent="send">
      <textarea v-model="draft" rows="1" maxlength="4000" placeholder="메시지 입력..." aria-label="메시지"
        :readonly="sending" @keydown.enter="onEnter"></textarea>
      <button type="submit" class="chat-primary send-button" aria-label="전송" :disabled="!connected || !draft.trim() || sending">
        <ChatIcon name="send" />
      </button>
    </form>
  </section>
</template>
