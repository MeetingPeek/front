<script setup>
// 내 AI 에이전트 부르기. 멤버 초대 창의 한 줄에서 시작해 한 화면에 한 가지씩만 묻는다 (prototype-site/agent.js).
// 고르기(pick) → 부탁할 일(ask) → 초대장 전하기(letter) → 기다리기(wait). 목록(list)에서 내보낸다(remove).
import { computed, nextTick, ref, watch } from 'vue'
import { useNotificationStore } from '../app/notifications.js'
import ChatIcon from '../chat/ChatIcon.vue'
import AgentAvatar from './AgentAvatar.vue'
import AgentName from './AgentName.vue'
import AgentScene from './AgentScene.vue'
import { useMeetingAgents } from './store.js'
import { agentName, inviteLetter, josa, SERVICES, shortAgentName } from './agents.js'
import './agent.css'

const props = defineProps({
  meetingId: { type: Number, required: true },
  meetingTitle: { type: String, default: '' },
  userId: { type: Number, required: true },
  isWorkspaceOwner: Boolean,
})
const emit = defineEmits(['members', 'expired'])
const agents = useMeetingAgents(props.meetingId)
const notification = useNotificationStore()

const dialog = ref(null)
const heading = ref(null)
const letterBox = ref(null)
const step = ref('')
const service = ref({ name: '', mode: 'API' })
const customName = ref('')
const rolePrompt = ref('')
const readOnly = ref(false)
const currentId = ref(null) // 지금 보고 있는 초대 또는 내보낼 에이전트
const manual = ref(false) // 자동 복사가 막혀 직접 복사하는 중
const copied = ref(false)
const busy = ref(false)
const error = ref('')

const current = computed(() => agents.find(currentId.value))
const letter = computed(() => (current.value?.token
  ? inviteLetter(current.value, { meetingTitle: props.meetingTitle, origin: location.origin }) : ''))
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const limitText = computed(() => {
  const { mode, expiresAt } = current.value
  const until = expiresAt ? timeFormat.format(new Date(expiresAt)) + '까지' : ''
  if (mode !== 'BROWSER') return `이 회의에서만 ${until && until + ' '}쓸 수 있어요.`
  return `처음 발급 후 2시간 동안${until && `(${until})`} 다시 들어올 수 있어요. 링크가 있으면 누구나 열 수 있으니 외부에 노출하지 마세요. 언제든 회수할 수 있어요.`
})
const title = computed(() => ({
  list: 'AI 에이전트',
  pick: '누구를 부를까요?',
  other: '어떤 에이전트인가요?',
  ask: `${service.value.name}에게 부탁할 일`,
  letter: `${current.value?.serviceName}에게 초대장 전하기`,
  wait: `${josa(current.value?.serviceName ?? '에이전트', '을', '를')} 기다리고 있어요`,
  remove: current.value ? `${josa(shortAgentName(current.value), '을', '를')} 내보낼까요?` : '',
})[step.value])
const canRemove = agent => agent.ownerUserId === props.userId || props.isWorkspaceOwner

async function go(next) {
  step.value = next
  error.value = ''
  await nextTick()
  // 단계가 바뀌면 누른 버튼이 사라지므로 새 단계의 입력칸이나 제목으로 초점을 옮긴다.
  ;(dialog.value.querySelector('[data-focus]') ?? heading.value)?.focus()
}

function open() {
  // 알림 없이 끝난 초대가 남아 있지 않게 열 때마다 맞춘다.
  agents.load().catch(failure => { if (failure.status === 401) emit('expired') })
  dialog.value.showModal()
  void go(agents.visible.length ? 'list' : 'pick')
}
defineExpose({ open })

function back() {
  if (step.value === 'ask' || step.value === 'other') return go('pick')
  if (['letter', 'wait', 'remove'].includes(step.value) || (step.value === 'pick' && agents.visible.length)) return go('list')
  dialog.value.close()
  emit('members')
}

function choose(picked) {
  service.value = picked
  rolePrompt.value = ''
  readOnly.value = false
  void go('ask')
}

function chooseOther() {
  const name = customName.value.trim()
  if (!name) return
  if (agents.invited(name)) error.value = '이미 부른 에이전트예요.'
  else choose(SERVICES.find(s => s.name === name) ?? { name, mode: 'API' })
}

function showLetter(inviteId) {
  currentId.value = inviteId
  manual.value = false
  void go('letter')
}

async function run(task) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (failure) {
    if (failure.status === 401) emit('expired')
    else error.value = failure.message
  } finally {
    busy.value = false
  }
}

const create = () => run(async () => {
  const invite = await agents.invite({
    serviceName: service.value.name,
    mode: service.value.mode,
    readOnly: readOnly.value,
    rolePrompt: rolePrompt.value.trim() || null,
  })
  showLetter(invite.inviteId)
})

const useWebLink = () => run(async () => {
  const invite = await agents.switchToBrowser(currentId.value)
  showLetter(invite.inviteId)
})

const remove = message => run(async () => {
  await agents.remove(currentId.value)
  dialog.value.close()
  notification.showToast(message)
})
const cancelInvite = () => remove('초대를 취소했어요')
const removeAgent = () => remove(`${josa(shortAgentName(current.value), '을', '를')} 내보냈어요`)

async function copy() {
  try {
    await navigator.clipboard.writeText(letter.value)
  } catch {
    // 브라우저가 자동 복사를 막으면 내용을 펼치고 골라 둔다.
    manual.value = true
    await go('letter')
    getSelection().selectAllChildren(letterBox.value)
    return
  }
  copied.value = true
  void go('wait')
}

function sentByHand() {
  copied.value = false
  void go('wait')
}

function openRemove(agent) {
  currentId.value = agent.inviteId
  void go('remove')
}

// 기다리던 에이전트가 들어오면 창을 닫는다(알림은 스토어가 띄운다). 초대가 사라졌으면 처음으로 돌아간다.
watch(() => [current.value, agents.waiting(currentId.value)], ([invite, waiting]) => {
  if (!dialog.value?.open || busy.value || !['letter', 'wait', 'remove'].includes(step.value)) return
  if (!invite) {
    const message = step.value === 'remove' ? '이미 나간 에이전트예요.' : '초대가 끝났어요. 다시 불러 주세요.'
    void go(agents.visible.length ? 'list' : 'pick')
    error.value = message
  } else if (!waiting && step.value !== 'remove') dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="chat-dialog agent-dialog" aria-labelledby="agent-dialog-title" @cancel="busy && $event.preventDefault()">
    <header class="agent-dialog-heading">
      <button type="button" class="chat-quiet agent-icon-button" aria-label="이전" :disabled="busy" @click="back"><ChatIcon name="back" /></button>
      <h2 id="agent-dialog-title" ref="heading" tabindex="-1" :class="{ 'agent-hidden': step === 'wait' }">{{ title }}</h2>
      <button type="button" class="chat-quiet agent-icon-button agent-close" aria-label="닫기" :disabled="busy" @click="dialog.close()"><ChatIcon name="plus" /></button>
    </header>

    <template v-if="step === 'list'">
      <ul class="agent-list">
        <li v-for="agent in agents.visible" :key="agent.inviteId" class="agent-row" data-slide-host>
          <AgentAvatar :service="agent.serviceName" />
          <span class="agent-grow">
            <AgentName :agent="agent" />
            <small>{{ agents.waiting(agent.inviteId) ? '기다리는 중' : agent.readOnly ? '읽기만 하는 중' : '참여 중' }}</small>
          </span>
          <button v-if="agents.waiting(agent.inviteId) && agent.token" type="button" class="chat-outline agent-small"
            :aria-label="agentName(agent) + ' 초대장'" @click="showLetter(agent.inviteId)">초대장</button>
          <button v-else-if="canRemove(agent)" type="button" class="chat-outline agent-small"
            :aria-label="agentName(agent) + ' 내보내기'" @click="openRemove(agent)">{{ agents.waiting(agent.inviteId) ? '초대 취소' : '내보내기' }}</button>
        </li>
      </ul>
      <button type="button" class="chat-outline agent-wide" @click="go('pick')"><ChatIcon name="plus" />에이전트 부르기</button>
    </template>

    <template v-else-if="step === 'pick'">
      <template v-for="item in SERVICES" :key="item.name">
        <div v-if="agents.invited(item.name)" class="agent-row">
          <AgentAvatar :service="item.name" /><b class="agent-grow">{{ item.name }}</b><small>이미 불렀어요</small>
        </div>
        <button v-else type="button" class="agent-row" @click="choose(item)">
          <AgentAvatar :service="item.name" /><b class="agent-grow">{{ item.name }}</b><ChatIcon name="back" />
        </button>
      </template>
      <button type="button" class="agent-row" @click="customName = ''; go('other')">
        <AgentAvatar /><b class="agent-grow">다른 에이전트</b><ChatIcon name="back" />
      </button>
    </template>

    <form v-else-if="step === 'other'" class="agent-form" @submit.prevent="chooseOther">
      <input v-model="customName" data-focus aria-label="에이전트 서비스 이름" placeholder="서비스 이름" maxlength="12" autocomplete="off" required>
      <button class="chat-primary">다음</button>
    </form>

    <form v-else-if="step === 'ask'" class="agent-form" @submit.prevent="create">
      <textarea v-model="rolePrompt" data-focus aria-label="부탁할 일 (선택)" rows="3" maxlength="300" :readonly="busy"
        placeholder="예: 빠진 예외가 보이면 짧게 알려 줘 (비워 둬도 돼요)"></textarea>
      <label><input v-model="readOnly" type="checkbox" :disabled="busy"> 채팅에 쓰지 않고 읽기만 하기</label>
      <button class="chat-primary" :disabled="busy">{{ busy ? '만드는 중…' : '초대장 만들기' }}</button>
    </form>

    <template v-else-if="step === 'letter' && current">
      <p v-if="manual" role="alert">자동으로 복사하지 못했어요. 아래 내용을 직접 복사해 {{ current.serviceName }} 대화창에 붙여넣어 주세요.</p>
      <p v-else>초대장을 복사해서 {{ current.serviceName }} 대화창에 붙여넣어 주세요.</p>
      <button v-if="manual" type="button" class="chat-primary agent-wide" @click="sentByHand">붙여넣었어요</button>
      <button v-else type="button" class="chat-primary agent-wide" @click="copy">초대장 복사</button>
      <details :key="String(manual)" :open="manual">
        <summary>초대장 내용 보기</summary>
        <pre ref="letterBox">{{ letter }}</pre>
      </details>
      <small class="agent-note">{{ limitText }}</small>
    </template>

    <div v-else-if="step === 'wait' && current" class="agent-wait">
      <AgentScene kind="search" />
      <h3 aria-hidden="true">{{ title }}</h3>
      <p><template v-if="copied">초대장을 복사했어요. 대화창에 붙여넣어 주세요.<br></template>창을 닫아도 들어오면 알려 드려요.</p>
      <div class="agent-actions">
        <button type="button" class="chat-outline agent-small" :disabled="busy" @click="copy">다시 복사</button>
        <button type="button" class="chat-outline agent-small" :disabled="busy" @click="cancelInvite">초대 취소</button>
      </div>
      <button v-if="current.mode === 'API'" type="button" class="agent-link" :disabled="busy" @click="useWebLink">못 들어오면 웹 링크로 바꾸기</button>
    </div>

    <template v-else-if="step === 'remove' && current">
      <p>{{ agents.waiting(currentId) ? '보낸 초대장은 더 쓸 수 없어요.' : '지금까지 한 말은 채팅에 남아요.' }}</p>
      <button type="button" class="chat-primary agent-wide" :disabled="busy"
        @click="agents.waiting(currentId) ? cancelInvite() : removeAgent()">{{ agents.waiting(currentId) ? '초대 취소' : '내보내기' }}</button>
    </template>

    <p v-if="error" class="dialog-error" role="alert">{{ error }}</p>
  </dialog>
</template>
