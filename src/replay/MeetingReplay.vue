<script setup>
// 실제 회의의 복기 보드 (F-015, F-017, F-018). 회의 보드 자리에 읽기 전용으로 겹쳐 보인다.
// 실시간 편집 보드는 뒤에서 그대로 살아 있고, "현재로 돌아가기"를 누르면 이 화면만 닫힌다.
// 요소를 눌러 고르면 현재 캔버스에 새 요소로 가져올 수 있다(과거 기록은 그대로 둔다).
import { computed } from 'vue'
import CanvasElement from '../canvas/CanvasElement.vue'
import ReplayTimeline from './ReplayTimeline.vue'
import { useMeetingReplay } from './meetingReplay.js'
import '../canvas/canvas.css'
import './replay.css'

const KIND = { CHAT: '채팅', ELEMENT_CREATE: '추가', ELEMENT_UPDATE: '수정', ELEMENT_DELETE: '삭제' }
const TYPE_NAME = { MEMO: '메모', NOTE: '메모', TEXT: '텍스트', RECT: '사각형', ELLIPSE: '원', ARROW: '화살표', STROKE: '펜' }
const SCREEN_NAME = { memo: '메모', text: '텍스트', rect: '사각형', ellipse: '원', arrow: '화살표', stroke: '펜' }
const BOARD = { width: 2000, height: 1200 }

const props = defineProps({
  meetingId: { type: Number, required: true },
  userId: { type: Number, required: true },
  members: { type: Array, default: () => [] },
})
const emit = defineEmits(['back', 'restore'])
const replay = useMeetingReplay(props.meetingId)

const names = computed(() => new Map(props.members.map(m => [m.userId, m.nickname])))
const nameOf = id => (id === props.userId ? '나' : names.value.get(id) ?? '참여자')
// 요소 종류는 만든 이벤트에만 있으므로 요소 번호로 찾아 둔다.
const elementType = computed(() => Object.fromEntries(
  replay.events.filter(e => e.type === 'ELEMENT_CREATE').map(e => [e.el, e.payload?.type]),
))
function describe(e) {
  if (!e) return '시작'
  if (e.type === 'CHAT') return `${nameOf(e.who)} 채팅`
  return `${nameOf(e.who)} ${TYPE_NAME[elementType.value[e.el]] ?? '요소'} ${KIND[e.type] ?? ''}`.trim()
}

const timeOf = at => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
const stamp = computed(() => (replay.current ? timeOf(replay.current.at) : '시작'))
const focusId = computed(() => (replay.current?.el != null ? String(replay.current.el) : null))
const empty = computed(() => !replay.loading && !replay.error && replay.total === 0)

function pick(event) {
  replay.select(event.target.closest?.('[data-id]')?.dataset.id ?? null)
}

function restore() {
  if (replay.selected) emit('restore', replay.selected)
}
</script>

<template>
  <div class="replay meeting-replay canvas-page">
    <section class="canvas dots" aria-label="당시 보드">
      <div class="replay-mode" role="status">
        <b>{{ stamp }} · 읽기 전용</b>
        <button type="button" class="primary" @click="emit('back')">현재로 돌아가기</button>
      </div>

      <p v-if="replay.loading" class="replay-note" role="status">회의 기록을 불러오는 중…</p>
      <div v-else-if="replay.error" class="replay-error" role="alert">
        {{ replay.errorMessage }}
        <button v-if="![401, 403, 404].includes(replay.error.status)" type="button" @click="replay.load(replay.pos || undefined)">다시 불러오기</button>
      </div>
      <p v-else-if="empty" class="replay-note">아직 기록된 회의 이벤트가 없어요. 메모를 남기거나 채팅을 보내면 여기서 다시 볼 수 있어요.</p>
      <p v-else-if="replay.board.error" class="replay-error" role="alert">회의 기록이 맞지 않아요. 다시 불러와 주세요.</p>

      <div v-if="replay.selected" class="restore-bar" role="group" aria-label="과거 요소 가져오기">
        <span>{{ stamp }}의 {{ SCREEN_NAME[replay.selected.type] ?? '요소' }}</span>
        <button type="button" class="primary" @click="restore">현재 캔버스로 가져오기</button>
        <button type="button" aria-label="선택 해제" title="선택 해제" @click="replay.select(null)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>

      <div class="scroller">
        <div class="board locked" :style="{ width: BOARD.width + 'px', height: BOARD.height + 'px' }" @pointerdown="pick">
          <p v-if="!replay.loading && !replay.error && !empty && !replay.board.list.length" class="empty">이 시점에는 보드가 비어 있어요.</p>
          <CanvasElement
            v-for="el in replay.board.list"
            :key="el.id"
            :el="el"
            :class="{ focus: focusId === el.id, selected: replay.selectedId === el.id }"
          />
        </div>
      </div>

      <ReplayTimeline
        v-if="replay.total"
        v-model:pos="replay.pos"
        v-model:unit="replay.unit"
        :events="replay.events"
        :describe="describe"
        end-label="마지막 기록"
      />
    </section>
  </div>
</template>
