<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { history } from './api.js'
import { openChatSocket } from './socket.js'
import ChatIcon from './ChatIcon.vue'

const props = defineProps({
  title: { type: String, default: '공용 채팅' },
  roomId: { type: Number, required: true },
  token: { type: String, required: true },
  user: { type: Object, required: true },
  members: { type: Array, required: true },
})
const emit = defineEmits(['expired', 'room-event', 'room-unavailable'])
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

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' })
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const memberNames = computed(() => new Map(props.members.map(member => [member.userId, member.nickname])))
const sorted = computed(() => [...messages.value.values()].sort((a, b) => a.payload.messageId - b.payload.messageId))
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
  for (const message of events) {
    if (message.type !== 'CHAT') continue
    messages.value.set(message.payload.messageId, message)
    if (matchesPending(message)) confirmSend()
  }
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
    let before = null
    do {
      const page = await history(props.token, props.roomId, before)
      if (closing || version !== syncVersion) return
      merge(page.messages)
      if (!latest) nextBefore.value = page.nextBefore
      historyLoaded = true
      before = page.nextBefore
    } while (latest && before != null && before > latest)
    if (follow) void jumpToLatest()
  } catch (error) {
    if (!closing && version === syncVersion) handleHistoryError(error)
  } finally {
    if (version === syncVersion) loading.value = false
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

function matchesPending(event) {
  return pending && event.who === props.user.userId && pending.clientMessageId === event.payload.clientMessageId
}

function confirmSend() {
  if (draft.value.trim() === pending.content) draft.value = ''
  pending = undefined
  stopSending('')
}

function receive(event, acknowledgement = false) {
  if (closing || event.type !== 'CHAT') return
  const confirmed = matchesPending(event)
  if (acknowledgement && !confirmed) return
  const isNew = !messages.value.has(event.payload.messageId)
  const follow = nearBottom() || confirmed
  merge([event])
  if (follow) void jumpToLatest()
  else if (isNew) showLatest.value = true
}

function send() {
  const content = draft.value.trim()
  if (!content || !connected.value || sending.value) return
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
      else if (error.code === 'CHAT_ACCESS_DENIED') emit('room-unavailable')
      else stopSending(error.message)
    },
    onRoomEvent(event) {
      if (!closing) emit('room-event', event)
    },
  })
})

onBeforeUnmount(() => {
  closing = true
  clearTimeout(sendTimer)
  void socket?.close()
})
</script>

<template>
  <section class="conversation-panel" :aria-label="title">
    <header class="conversation-heading">
      <h2><ChatIcon name="chat" />{{ title }}</h2>
      <span v-if="!connected" class="connection-status" role="status">연결 중…</span>
    </header>

    <div ref="log" class="conversation-log" @scroll="nearBottom() && (showLatest = false)">
      <p v-if="loading" class="conversation-empty" role="status">메시지를 불러오는 중…</p>
      <div v-else-if="!messages.size && !historyError" class="conversation-empty">
        <ChatIcon name="plane" />
        <p>첫 메시지를 보내 보세요.</p>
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
        <div v-for="message in day.messages" :key="message.payload.messageId" class="conversation-message"
          :class="{ 'message-mine': message.who === user.userId }">
          <span v-if="message.who !== user.userId" class="chat-avatar" aria-hidden="true">{{ sender(message.who).slice(-2) }}</span>
          <div class="message-content">
            <div class="message-byline">
              <b>{{ sender(message.who) }}</b>
              <time :datetime="message.at">{{ timeFormat.format(new Date(message.at)) }}</time>
            </div>
            <p class="message-bubble">{{ message.payload.content }}</p>
          </div>
        </div>
      </section>
    </div>

    <button v-if="showLatest" type="button" class="chat-outline latest-message" @click="jumpToLatest">최신 메시지 보기</button>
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
