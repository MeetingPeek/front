<script setup>
// 회의 캔버스 왼쪽 아래 피크와 패널, 위쪽 근거 띠. 화면 내용은 views.js에 등록된 컴포넌트가 채운다.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { josa, shortAgentName } from '../agent/agents.js'
import { shortName } from '../app/slideName.js'
import { narrow } from '../app/narrow.js'
import { useAuthStore } from '../auth/store.js'
import MeetingMascot from '../replay/MeetingMascot.vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { QUESTION_MAX, routeInput, useAsk } from './ask.js'
import { useBoardPlan } from './boardPlan.js'
import PeekIcon from './PeekIcon.vue'
import { usePeek } from './store.js'
import { VIEWS } from './views.js'
import './peek.css'

const props = defineProps({
  meetingId: { type: Number, required: true },
  pose: { type: String, default: 'sleep' },
  boardHeight: { type: Number, default: 0 },
  timeOf: { type: Function, required: true },
  describe: { type: Function, required: true },
  nameOf: { type: Function, required: true },
})
const auth = useAuthStore()
const peek = usePeek(props.meetingId)
const ask = useAsk(props.meetingId)
const plan = useBoardPlan(props.meetingId)
const board = inject('peekBoard')
const replay = useMeetingReplay(props.meetingId)
const route = useRoute()
const helper = ref(null)
const panel = ref(null)
const busy = ref(false)
const input = ref(null)
const question = ref('')
const routing = ref(false) // 애매한 말을 어디로 보낼지 서버에 묻는 중
const waiting = computed(() => routing.value || ask.loading || plan.loading)
const menuViews = VIEWS.filter(view => !view.hidden)
const current = computed(() => VIEWS.find(view => view.id === peek.view) ?? null)
const face = computed(() => {
  if (peek.open) return busy.value || routing.value ? 'reading' : 'done'
  return props.pose === 'sleep' && peek.calling ? 'awake' : props.pose
})
const sourceEvent = computed(() => (peek.source ? replay.events[peek.source.seq - 1] ?? null : null))
// 근거에 설명 글자가 없을 때 회의 기록에서 대신 읽는다.
provide('peekDescribeSource', ({ seq }) => {
  const event = replay.events[seq - 1]
  return event ? props.describe(event) : '회의 기록'
})
// 지운 사람: "이서윤님이", 에이전트면 "이서윤의 클로드가"
provide('peekDeletedBy', ({ who, payload }) =>
  (payload?.agent ? josa(shortAgentName(payload.agent), '이', '가') : `${shortName(props.nameOf(who))}님이`))
const fromCommon = computed(() => route.query.from === 'common' && replay.active && replay.current)

watch(() => [peek.open, peek.view], async ([open]) => {
  if (!open) busy.value = false
  else {
    await nextTick()
    // 아래 입력창에서 물었으면 이어서 쓸 수 있게 그대로 둔다.
    if (document.activeElement !== input.value) panel.value?.focus({ preventScroll: true })
  }
}, { immediate: true }) // 회의 목록에서 캐치업을 바로 열고 들어올 수도 있다

// 메뉴에서 보드에 정리를 고르면 바로 기본 초안을 만든다. 떠 있는 초안이 있으면 이어서 고친다.
function openView(id) {
  if (routing.value) return
  if (id === 'board-plan' && !plan.drafts.length) void plan.send('')
  peek.show(id)
}

// 보드 초안에 하는 말과 실행 명령이면 그 화면으로, 나머지는 모두 질문으로 보낸다.
// 보낼 곳이 정해질 때까지 쓴 말은 입력창에 그대로 둔다.
let routeRequest = null
async function submit() {
  const text = question.value.trim()
  if (!text || waiting.value) return
  const request = routeRequest = new AbortController()
  const state = { hasDrafts: plan.drafts.length > 0, hasRecentCommit: plan.hasRecentCommit, view: peek.view }
  routing.value = true
  const target = await routeInput(auth.token, props.meetingId, text, state,
    { signal: request.signal, onExpired: () => { peek.expired = true } })
  if (request.signal.aborted) return
  routing.value = false
  // 기다리는 동안 보드에서 다른 질문을 시작했으면 그 답이 끝난 뒤 다시 보낼 수 있게 남겨 둔다.
  if (!target || waiting.value) return
  if (target === 'board-plan') void plan.send(text)
  else if (target === 'ask') void ask.ask(text)
  question.value = ''
  // 기다리는 동안 패널을 닫았으면 다시 열지 않고, 다음에 열 때 보이게만 한다.
  if (!peek.open) {
    peek.view = target
    return
  }
  peek.show(target)
  input.value?.focus()
}
// 한글 조합 중 엔터는 글자 확정용
function onEnter(e) {
  if (e.isComposing || e.keyCode === 229) e.preventDefault()
}

function closeByKey() {
  peek.close()
  helper.value?.querySelector('.mascot')?.focus()
}
// 패널 밖을 누르면 닫는다. 휴대폰에서는 떠 있는 창이 아니라 탭(MeetingBoard)이라 탭으로만 바꾼다.
function onPointerDown(e) {
  if (peek.open && !narrow.value && !helper.value?.contains(e.target)) peek.close()
}
// 넣기와 되돌리기 결과는 잠시만 띄운다. 그 뒤에도 말이나 피크 화면에서 되돌릴 수 있다.
const FEEDBACK_TIME = 10_000
let feedbackTimer = null
watch(() => plan.feedback, text => {
  clearTimeout(feedbackTimer)
  if (text) feedbackTimer = setTimeout(() => { plan.feedback = '' }, FEEDBACK_TIME)
})
onMounted(() => {
  plan.attach(board)
  document.addEventListener('pointerdown', onPointerDown)
})
onBeforeUnmount(() => {
  routeRequest?.abort()
  plan.detach(board)
  clearTimeout(feedbackTimer)
  document.removeEventListener('pointerdown', onPointerDown)
})
</script>

<template>
  <div ref="helper" class="helper" :class="{ 'peek-open': peek.open }" :style="{ '--board-h': boardHeight + 'px' }">
    <button v-if="peek.calling" type="button" class="peek-call" @click="peek.show('catch-up')">
      못 본 변경 <b>{{ peek.missed.length }}개</b>
    </button>
    <MeetingMascot :pose="face" aria-label="피크, 회의 도우미" aria-controls="peek" :aria-expanded="peek.open" @click="peek.toggle()" />
    <!-- 패널에 있을 때 누른 키가 캔버스 단축키(삭제 등)로 가지 않게 막는다. -->
    <section v-if="peek.open" id="peek" ref="panel" class="peek-panel" tabindex="-1" aria-label="피크, 회의 도우미"
      @keydown.stop @keydown.esc="closeByKey">
      <header>
        <button v-if="current" type="button" aria-label="피크 메뉴로" title="피크 메뉴로" @click="peek.show('home')"><PeekIcon d="m15 6-6 6 6 6" /></button>
        <b>{{ current?.title ?? '피크' }}</b>
        <small>나만 보여요</small>
        <!-- 휴대폰에서는 아래 탭으로 오가므로 닫기가 없다. -->
        <button v-if="!narrow" type="button" aria-label="닫기" title="닫기" @click="closeByKey"><PeekIcon d="M6 6l12 12M18 6 6 18" /></button>
      </header>
      <div class="peek-body">
        <component :is="current.component" v-if="current" :key="current.id" :meeting-id="meetingId" :time-of="timeOf"
          v-bind="current.props"
          @busy="value => (busy = value)" />
        <template v-else>
          <button v-for="view in menuViews" :key="view.id" type="button" class="peek-menu" @click="openView(view.id)">
            <PeekIcon :d="view.icon" />
            <span><b>{{ view.title }}</b><small>{{ view.note(peek) }}</small></span>
          </button>
        </template>
      </div>
      <form class="peek-ask" @submit.prevent="submit">
        <input ref="input" v-model="question" aria-label="피크에게 묻거나 시키기" :placeholder="plan.drafts.length ? '초안 고치기: 할 일은 표로 바꿔줘' : '피크에게 물어보거나 시켜보세요'"
          :maxlength="QUESTION_MAX" :readonly="routing" :aria-busy="routing"
          autocomplete="off" required @keydown.enter="onEnter">
        <button type="submit" aria-label="보내기" title="보내기" :disabled="waiting || (narrow && !question.trim())"><PeekIcon d="M12 20V4m-7 7 7-7 7 7" /></button>
      </form>
    </section>
  </div>
  <div v-if="peek.tour" class="peek-strip" role="status">
    <small v-if="peek.tour.entries.length > 1">{{ peek.tour.index + 1 }}/{{ peek.tour.entries.length }}</small>
    <span class="peek-strip-text">
      <b>{{ peek.source.text }}</b>
      <small v-if="sourceEvent">{{ timeOf(sourceEvent.at) }} {{ describe(sourceEvent) }}</small>
    </span>
    <template v-if="peek.tour.entries.length > 1">
      <button type="button" aria-label="이전 근거" title="이전 근거" :disabled="!peek.tour.index" @click="peek.moveTour(-1)"><PeekIcon d="m15 6-6 6 6 6" /></button>
      <button type="button" aria-label="다음 근거" title="다음 근거" :disabled="peek.tour.index === peek.tour.entries.length - 1" @click="peek.moveTour(1)"><PeekIcon d="m9 6 6 6-6 6" /></button>
    </template>
    <button type="button" class="peek-outline" @click="peek.backToList()">목록으로</button>
  </div>
  <div v-else-if="plan.drafts.length" class="peek-strip" role="status">
    <span class="peek-strip-text">
      <b>점선 초안은 아직 나만 보여요</b>
      <small>{{ plan.feedback || '끌거나 말로 수정해 보세요' }}</small>
    </span>
    <button type="button" class="peek-outline" @click="plan.cancel()">취소</button>
    <button type="button" class="peek-action" @click="plan.commit()">보드에 넣기 {{ plan.drafts.length }}</button>
  </div>
  <div v-else-if="plan.feedback" class="peek-strip" role="status">
    <span class="peek-strip-text"><b>{{ plan.feedback }}</b></span>
    <button v-if="plan.hasRecentCommit" type="button" class="peek-outline" @click="plan.undoLastCommit()">되돌리기</button>
    <button type="button" aria-label="알림 닫기" title="닫기" @click="plan.feedback = ''"><PeekIcon d="M6 6l12 12M18 6 6 18" /></button>
  </div>
  <div v-else-if="fromCommon" class="peek-strip" role="status">
    <span class="peek-strip-text">
      <b>{{ describe(replay.current) }}</b>
      <small>{{ timeOf(replay.current.at) }}</small>
    </span>
    <RouterLink class="peek-back-link" :to="{ name: 'workspace-chat', params: { id: route.params.id }, query: { view: 'chat' } }">
      공용 채팅으로
    </RouterLink>
  </div>
</template>
