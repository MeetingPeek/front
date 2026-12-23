<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { history } from './api.js'
import { getMeetingEvents } from '../meeting/api.js'
import { openChatSocket } from './socket.js'
import ChatIcon from './ChatIcon.vue'
import PlaneBuddy from './PlaneBuddy.vue'
import ProofreadControl from '../ai/ProofreadControl.vue'
import { displayNickname, nicknameInitials } from '../app/nickname.js'
import SlideName from '../app/SlideName.vue'
import AgentAvatar from '../agent/AgentAvatar.vue'
import AgentName from '../agent/AgentName.vue'
import { agentName, isMyMessage } from '../agent/agents.js'
import PeekAvatar from './PeekAvatar.vue'
import PeekReplyCards from './PeekReplyCards.vue'
import { PeekText } from './peekReply.js'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { CLEAR_RECENT, clampChatHeight, fullscreen } from '../canvas/fullscreen.js'
import { narrow } from '../app/narrow.js'

const props = defineProps({
  title: { type: String, default: '공용 채팅' },
  roomId: { type: Number, required: true },
  meetingId: { type: Number, default: null },
  token: { type: String, required: true },
  user: { type: Object, required: true },
  members: { type: Array, required: true },
  workspaceChat: Boolean,
  // 휴대폰 회의 화면에서 다른 탭을 보는 동안. 화면에서만 숨기고 연결과 받은 메시지는 그대로 둔다.
  stowed: Boolean,
})
const emit = defineEmits(['expired', 'room-event', 'room-unavailable', 'latest'])
const messages = ref(new Map())
const draft = ref('')
const composer = ref(null)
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
let sharedRetry
let finishShared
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

// 캔버스 전체화면이면 회의 채팅은 캔버스 위에 떠 있는 패널이 된다. 높이는 아래 손잡이로 바꾸고,
// 투명 모드를 켜면 마우스가 없을 때 배경이 거의 사라지고 최근 메시지 몇 개만 남는다(복기 중이거나 올리면 다시 불투명).
const FLOAT_KEY = 'meetingpeek.floatingChat'
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(FLOAT_KEY)) ?? {} } catch { return {} }
})()
const clear = ref(Boolean(saved.clear))
// 휴대폰에서는 띄우지 않는다. 보드를 덮어서, 전체화면에서도 채팅 탭(MeetingBoard)을 쓴다.
const floating = computed(() => isMeeting.value && fullscreen.value && !narrow.value)
const floatHeight = ref(Number(saved.height) || 440)
const panel = ref(null)
// 투명 모드에서 최근 메시지만 남기는 건 채팅을 맨 아래(최신)에 두고 있을 때뿐이다. 위로 올려 읽는 중이면 그 자리를 그대로 둔다.
const atBottom = ref(true)
const recent = computed(() => new Set(sorted.value.slice(-CLEAR_RECENT).map(m => m.payload.messageId)))
const isOld = message => floating.value && atBottom.value && !recent.value.has(message.payload.messageId)
function onLogScroll() {
  atBottom.value = nearBottom()
  if (atBottom.value) showLatest.value = false
}
watch(() => sorted.value.length, () => nextTick(() => { atBottom.value = nearBottom() }))
watch([clear, floatHeight], () => {
  try { localStorage.setItem(FLOAT_KEY, JSON.stringify({ clear: clear.value, height: floatHeight.value })) } catch { /* 저장 못 해도 동작은 같다 */ }
})
// 떠 있는 패널로 바뀌거나 돌아올 때 크기가 달라진다. 맨 아래에서 보고 있었으면 맨 아래를 지키고, 아니면 그대로 둔다.
watch(floating, on => {
  const follow = nearBottom()
  nextTick(() => {
    if (on) floatHeight.value = fitHeight(floatHeight.value)
    if (follow) void jumpToLatest()
  })
})
const maxFloatHeight = () => parseFloat(getComputedStyle(panel.value).maxHeight) || Infinity
const fitHeight = h => (panel.value ? clampChatHeight(h, maxFloatHeight()) : h)
function startResize(e) {
  if (e.button !== 0) return
  e.preventDefault()
  const startY = e.clientY
  const startH = panel.value.getBoundingClientRect().height
  const max = maxFloatHeight()
  const move = ev => { floatHeight.value = clampChatHeight(startH + ev.clientY - startY, max) }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
function resizeByKey(e) {
  const step = { ArrowUp: -40, ArrowDown: 40 }[e.key]
  if (!step) return
  e.preventDefault()
  floatHeight.value = fitHeight(floatHeight.value + step)
}

function sender(id) {
  if (id === props.user.userId) return displayNickname(props.user.nickname, props.user.loginId)
  if (id == null) return '탈퇴한 사용자'
  return memberNames.value.get(id) ?? '이전 멤버'
}

// 말한 사람 이름. 에이전트는 who가 주인이라 payload.agent를 먼저 보고 "주인의 서비스"로 적는다.
const agentOf = message => message.payload.agent
const speaker = message => (isPeek(message) ? '피크' : agentOf(message) ? agentName(agentOf(message)) : sender(message.who))
const isMine = message => isMyMessage(message, props.user.userId)

const isPeek = message => props.workspaceChat && Array.isArray(message.payload.peekCards)
const peekMention = /(?<![\p{L}\p{N}_])@피크(?![\p{L}\p{N}_])/u
const canAskPeek = computed(() => !sending.value && (draft.value.length <= 3996 || peekMention.test(draft.value)))

function askPeek() {
  if (!canAskPeek.value) return
  if (!peekMention.test(draft.value)) draft.value = '@피크 ' + draft.value
  composer.value?.focus()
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

// 숨은 동안에는 크기를 잴 수 없으므로 숨기 직전 위치로 답한다.
let stowedAt = props.stowed ? { bottom: true, top: 0 } : null
function nearBottom() {
  if (stowedAt) return stowedAt.bottom
  const el = log.value
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 72
}

async function jumpToLatest() {
  await nextTick()
  if (log.value) log.value.scrollTop = log.value.scrollHeight
  showLatest.value = false
}

// 숨기 전에 맨 아래였으면 다시 볼 때도 맨 아래(그사이 온 메시지까지)를, 위로 올려 읽던 중이면 그 자리를 보여 준다.
// 과거 시점을 보는 중이면 그 시점의 메시지로 맞춘다.
watch(() => props.stowed, on => {
  if (on) stowedAt = { bottom: atBottom.value, top: log.value?.scrollTop ?? 0 }
}, { flush: 'pre' })
watch(() => props.stowed, on => {
  if (on || !stowedAt) return
  const { bottom, top } = stowedAt
  stowedAt = null
  if (highlighted.value != null) showHighlighted('auto')
  else if (bottom) void jumpToLatest()
  else if (log.value) log.value.scrollTop = top
}, { flush: 'post' })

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
  const finish = finishShared
  finishShared = undefined
  finish?.(message)
}

function matchesPending(event, clientMessageId = event.payload.clientMessageId) {
  return pending && event.who === props.user.userId && pending.clientMessageId === clientMessageId
}

function confirmSend() {
  if (pending.shared) sharedRetry = undefined
  else if (draft.value.trim() === pending.content) draft.value = ''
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

function sendMessage(content, shared = false) {
  if (!messages.value.size) launchPlane()
  const previous = shared ? sharedRetry : pending?.shared ? null : pending
  if (previous?.content !== content) {
    const id = globalThis.crypto.randomUUID?.() ?? Array.from(
      globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0'),
    ).join('')
    pending = { content, clientMessageId: id, shared }
  } else pending = previous
  if (shared) sharedRetry = pending
  sendError.value = ''
  sending.value = true
  try {
    socket.send({ content, clientMessageId: pending.clientMessageId })
    sendTimer = setTimeout(() => stopSending('전송을 확인하지 못했어요. 다시 전송해 주세요.'), 8000)
  } catch {
    stopSending('연결이 끊겼어요. 다시 연결되면 전송해 주세요.')
  }
}

function send() {
  const content = draft.value.trim()
  if (content && connected.value && !sending.value) sendMessage(content)
}

function shareText(text) {
  const content = text.trim()
  if (!content || content.length > 4000) return Promise.reject(new Error('채팅은 4,000자까지 올릴 수 있어요.'))
  if (closing || !connected.value || sending.value) {
    return Promise.reject(new Error('회의 채팅에 연결된 뒤 다시 시도해 주세요.'))
  }
  return new Promise((resolve, reject) => {
    finishShared = message => message ? reject(new Error(message)) : resolve()
    sendMessage(content, true)
  })
}

defineExpose({ shareText })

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
function showHighlighted(behavior = 'smooth') {
  log.value?.querySelector(`[data-seq="${highlighted.value}"]`)?.scrollIntoView({ block: 'nearest', behavior })
}
watch(highlighted, async seq => {
  if (seq == null) return
  await nextTick()
  showHighlighted()
})

onBeforeUnmount(() => {
  closing = true
  stopSending('회의 채팅이 닫혔어요.')
  void socket?.close()
})
</script>

<template>
  <section ref="panel" class="conversation-panel"
    :class="{ stowed, ready: draft.trim(), 'chat-floating': floating, 'chat-clear': floating && clear }"
    :style="floating ? { '--float-h': floatHeight + 'px' } : null" :aria-label="title">
    <header class="conversation-heading" data-slide-host>
      <h2><ChatIcon name="chat" /><SlideName>{{ title }}</SlideName></h2>
      <span v-if="!connected" class="connection-status" role="status">연결 중…</span>
      <!-- 투명 모드: 도구 막대 버튼처럼 켜지면 노랗게 채워진다. 아이콘은 반쯤 비친 말풍선. -->
      <button v-if="floating" type="button" class="clear-toggle" :aria-pressed="clear" aria-label="투명 모드"
        :title="clear ? '투명 모드 끄기' : '투명 모드: 마우스를 치우면 배경이 비치고 최근 메시지만 보여요'" @click="clear = !clear">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" stroke-dasharray="3 2.6" />
          <path d="M8 9h8M8 12.5h5" />
        </svg>
      </button>
    </header>

    <div ref="log" class="conversation-log" @scroll="onLogScroll">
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
          :class="{ 'message-old': isOld(message), 'message-mine': isMine(message), 'message-focus': highlighted !== null && highlighted === message.seq, 'message-after': isAfter(message),
            'message-peek': isPeek(message) }"
          :data-seq="isMeeting ? message.seq : null">
          <PeekAvatar v-if="isPeek(message)" />
          <AgentAvatar v-else-if="agentOf(message)" :service="agentOf(message).serviceName" />
          <span v-else-if="!isMine(message)" class="chat-avatar" aria-hidden="true">
            {{ nicknameInitials(speaker(message)) }}
          </span>
          <div class="message-content">
            <div class="message-byline" data-slide-host>
              <AgentName v-if="!isPeek(message) && agentOf(message)" :agent="agentOf(message)" />
              <SlideName v-else tag="b">{{ speaker(message) }}</SlideName>
              <time :datetime="message.at">{{ timeFormat.format(new Date(message.at)) }}</time>
              <small v-if="agentOf(message)" class="message-agent">AI 에이전트</small>
            </div>
            <button v-if="replay" type="button" class="message-bubble message-replay"
              :aria-current="highlighted === message.seq ? 'true' : null"
              :title="timeFormat.format(new Date(message.at)) + ' 당시 보드 보기'"
              :aria-label="`${message.payload.content} (${timeFormat.format(new Date(message.at))} 당시 보드 보기)`"
              @click="openAt(message)"><PeekText :content="message.payload.content" /></button>
            <PeekText v-else class="message-bubble" :content="message.payload.content" />
            <PeekReplyCards v-if="workspaceChat && message.payload.peekCards?.length" :room-id="roomId" :cards="message.payload.peekCards" />
          </div>
        </div>
        </template>
      </section>
    </div>

    <button v-if="showLatest" type="button" class="chat-outline latest-message" @click="jumpToLatest">최신 메시지 보기</button>
    <p v-if="replay" class="replay-hint">메시지를 누르면 당시 보드가 열려요</p>
    <p v-if="sendError" class="send-error" role="alert">{{ sendError }}</p>
    <form class="conversation-composer" @submit.prevent="send">
      <textarea ref="composer" v-model="draft" rows="1" maxlength="4000"
        :placeholder="workspaceChat ? '메시지 입력, @피크로 물어보기' : '메시지 입력…'" aria-label="메시지"
        :readonly="sending" @keydown.enter="onEnter"></textarea>
      <button v-if="workspaceChat" type="button" class="peek-mention" :disabled="!canAskPeek" @click="askPeek">피크에게 묻기</button>
      <ProofreadControl v-model="draft" class="conversation-proofread" :token="token" :max-length="4000" :blocked="sending" />
      <button type="submit" class="chat-primary send-button" aria-label="전송" :disabled="!connected || !draft.trim() || sending">
        <ChatIcon name="send" />
      </button>
    </form>
    <div v-if="floating" class="float-grip" role="separator" aria-orientation="horizontal" aria-label="채팅 높이 조절 (위아래 화살표)"
      :aria-valuenow="floatHeight" tabindex="0" title="끌어서 높이 조절" @pointerdown="startResize" @keydown="resizeByKey" />
  </section>
</template>
