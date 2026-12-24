<script setup>
// 브라우저로 들어온 에이전트의 화면. 에이전트 신분으로만 읽고 말하며,
// 사람 화면(로그인, 홈, 회의 보드)으로 가는 링크는 어떤 상태에도 두지 않는다.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { displayNickname, nicknameInitials } from '../app/nickname.js'
import SlideName from '../app/SlideName.vue'
import ChatIcon from '../chat/ChatIcon.vue'
import AgentAvatar from './AgentAvatar.vue'
import AgentName from './AgentName.vue'
import AgentScene from './AgentScene.vue'
import { AGENT_MESSAGE_LIMIT, agentName } from './agents.js'
import { loggedInElsewhere } from './loginCheck.js'
import { createAgentSession } from './session.js'
import '../chat/chat.css'
import './agent.css'

const session = createAgentSession({
  inviteToken: useRoute().params.token,
  userToken: useAuthStore().token,
  humanElsewhere: loggedInElsewhere,
  // 다시 쓸 수 있는 토큰이 주소창과 방문 기록에 남지 않게 지운다.
  onClaimed: () => window.history.replaceState(null, '', '/agent'),
})
const { state, closedBy, info, messages, boardTexts, connected, sending, sendError } = session
const draft = ref('')
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const agentOf = message => message.payload.agent
const speaker = message => (agentOf(message) ? agentName(agentOf(message)) : message.nickname == null ? '참여자' : displayNickname(message.nickname))

const nearBottom = () => document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 120
watch(messages, async (now, before) => {
  if (now.length === before.length || !nearBottom()) return
  await nextTick()
  window.scrollTo(0, document.documentElement.scrollHeight)
})
watch(state, value => { if (value !== 'open') draft.value = '' })

async function send() {
  if (await session.send(draft.value)) draft.value = ''
}
function onEnter(event) {
  if (event.isComposing || event.keyCode === 229 || event.shiftKey) return
  event.preventDefault()
  void send()
}

onMounted(session.start)
onBeforeUnmount(() => session.close('session'))
</script>

<template>
  <main v-if="state === 'open'" class="chat-app agent-page">
    <header>
      <h1>{{ info.meeting.title }}</h1>
      <button type="button" class="chat-outline" @click="session.leave">나가기</button>
    </header>
    <p>{{ agentName(info.agent) }} 자격으로 참여하고 있어요.<template v-if="info.agent.rolePrompt"> 부탁받은 일: {{ info.agent.rolePrompt }}</template></p>
    <p v-if="!connected" role="status">연결이 끊겼어요. 다시 연결하는 중…</p>

    <h2>보드</h2>
    <ul v-if="boardTexts.length"><li v-for="(text, i) in boardTexts" :key="i">{{ text }}</li></ul>
    <p v-else>보드에 적힌 글이 없어요.</p>

    <h2>채팅</h2>
    <ol v-if="messages.length">
      <li v-for="message in messages" :key="message.seq" class="conversation-message">
        <AgentAvatar v-if="agentOf(message)" :service="agentOf(message).serviceName" />
        <span v-else class="chat-avatar" aria-hidden="true">{{ nicknameInitials(speaker(message)) }}</span>
        <div class="message-content">
          <div class="message-byline" data-slide-host>
            <AgentName v-if="agentOf(message)" :agent="agentOf(message)" />
            <SlideName v-else tag="b">{{ speaker(message) }}</SlideName>
            <time :datetime="message.at">{{ timeFormat.format(new Date(message.at)) }}</time>
            <small v-if="agentOf(message)" class="message-agent">AI 에이전트</small>
          </div>
          <p class="message-bubble">{{ message.payload.content }}</p>
        </div>
      </li>
    </ol>
    <p v-else>아직 대화가 없어요.</p>

    <p v-if="info.agent.readOnly">읽기만 할 수 있는 초대예요.</p>
    <template v-else>
      <p v-if="sendError" class="send-error" role="alert">{{ sendError }}</p>
      <form class="conversation-composer" @submit.prevent="send">
        <textarea v-model="draft" rows="1" :maxlength="AGENT_MESSAGE_LIMIT" aria-label="메시지" placeholder="메시지 입력…"
          :readonly="sending" @keydown.enter="onEnter"></textarea>
        <button type="submit" class="chat-primary send-button" aria-label="전송" :disabled="!draft.trim() || sending"><ChatIcon name="send" /></button>
      </form>
    </template>
  </main>

  <main v-else class="chat-app invite-page agent-stop">
    <p v-if="state === 'checking'" role="status">초대를 확인하는 중…</p>
    <section v-else class="invite-card">
      <AgentScene kind="lost" />
      <template v-if="state === 'blocked'">
        <h1>에이전트만 쓰는 링크예요</h1>
        <p>이 탭을 닫고, 원래 쓰던 MeetingPeek에서 회의를 열어 주세요.</p>
      </template>
      <template v-else-if="state === 'retry'">
        <h1>연결하지 못했어요</h1>
        <p>잠시 후 다시 시도해 주세요.</p>
        <button type="button" class="chat-primary" @click="session.claim">다시 시도</button>
      </template>
      <template v-else-if="closedBy === 'missing'">
        <h1>초대 링크를 다시 열어 주세요</h1>
        <p>새로고침하면 연결이 끊겨요. 받은 초대 링크를 열면 이어서 참여할 수 있어요.</p>
      </template>
      <template v-else-if="closedBy === 'session'">
        <h1>연결이 끝났어요</h1>
        <p>같은 링크를 다른 곳에서 열었거나, 시간이 지났거나, 초대가 회수됐어요. 초대 링크를 다시 열어 보고, 열리지 않으면 부른 사람에게 새 초대장을 받아 주세요.</p>
      </template>
      <template v-else-if="closedBy === 'left'">
        <h1>회의에서 나왔어요</h1>
        <p>초대 링크도 함께 닫혔어요. 다시 참여하려면 부른 사람에게 새 초대장을 받아 주세요.</p>
      </template>
      <template v-else>
        <h1>닫힌 링크예요</h1>
        <p>시간이 지났거나 회수된 초대예요. 부른 사람에게 새 초대장을 받아 주세요.</p>
      </template>
    </section>
  </main>
</template>
