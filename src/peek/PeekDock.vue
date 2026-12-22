<script setup>
// 회의 캔버스 왼쪽 아래 피크와 패널, 위쪽 근거 띠. 화면 내용은 views.js에 등록된 컴포넌트가 채운다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import MeetingMascot from '../replay/MeetingMascot.vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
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
})
const peek = usePeek(props.meetingId)
const replay = useMeetingReplay(props.meetingId)
const route = useRoute()
const helper = ref(null)
const panel = ref(null)
const busy = ref(false)
const current = computed(() => VIEWS.find(view => view.id === peek.view) ?? null)
const face = computed(() => {
  if (peek.open) return busy.value ? 'reading' : 'done'
  return props.pose === 'sleep' && peek.calling ? 'awake' : props.pose
})
const sourceEvent = computed(() => (peek.source ? replay.events[peek.source.seq - 1] ?? null : null))
const fromCommon = computed(() => route.query.from === 'common' && replay.active && replay.current)

watch(() => [peek.open, peek.view], async ([open]) => {
  if (!open) busy.value = false
  else {
    await nextTick()
    panel.value?.focus({ preventScroll: true })
  }
}, { immediate: true }) // 회의 목록에서 캐치업을 바로 열고 들어올 수도 있다

function closeByKey() {
  peek.close()
  helper.value?.querySelector('.mascot')?.focus()
}
// 패널 밖을 누르면 닫는다.
function onPointerDown(e) {
  if (peek.open && !helper.value?.contains(e.target)) peek.close()
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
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
        <button type="button" aria-label="닫기" title="닫기" @click="closeByKey"><PeekIcon d="M6 6l12 12M18 6 6 18" /></button>
      </header>
      <div class="peek-body">
        <component :is="current.component" v-if="current" :key="current.id" :meeting-id="meetingId" :time-of="timeOf"
          v-bind="current.props"
          @busy="value => (busy = value)" />
        <template v-else>
          <button v-for="view in VIEWS" :key="view.id" type="button" class="peek-menu" @click="peek.show(view.id)">
            <PeekIcon :d="view.icon" />
            <span><b>{{ view.title }}</b><small>{{ view.note(peek) }}</small></span>
          </button>
        </template>
      </div>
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
