<script setup>
// 회의 복기 화면 (WBS 3.8, F-015). 지금은 예시 회의로 동작하고, 서버 연동 뒤에는 회의 이벤트 조회 결과를 넣는다.
// 메시지를 누르거나 타임라인을 움직이면 그 순번까지 적용한 보드를 읽기 전용으로 보여 준다.
import { computed, ref } from 'vue'
import CanvasElement from '../canvas/CanvasElement.vue'
import { stacked } from '../canvas/layers.js'
import { boardAt, checkEvents } from './events.js'
import ReplayTimeline from './ReplayTimeline.vue'
import { timeReader } from './time.js'
import { SAMPLE_EVENTS, SAMPLE_MEETING } from './sample.js'
import '../canvas/canvas.css'
import './replay.css'

const BOARD = { width: 2000, height: 1200 }
const KIND = { CHAT: '채팅', ELEMENT_CREATE: '추가', ELEMENT_UPDATE: '수정', ELEMENT_DELETE: '삭제' }
const TYPE_NAME = { MEMO: '메모', NOTE: '메모', TEXT: '텍스트', RECT: '사각형', ELLIPSE: '원', DIAMOND: '마름모', ARROW: '화살표', STROKE: '펜' }

const meeting = SAMPLE_MEETING
let events = []
let loadError = null
try {
  events = checkEvents(SAMPLE_EVENTS, { meetingId: meeting.meetingId })
} catch (e) {
  loadError = e
}

const total = events.length
const pos = ref(total) // 끝이면 현재 보드
const unit = ref('event')

const history = computed(() => pos.value < total)
const current = computed(() => events[pos.value - 1] ?? null)
const board = computed(() => {
  try {
    const now = boardAt(events, pos.value)
    return { ...now, list: stacked(now.list), error: null }
  } catch (e) {
    return { list: [], error: e }
  }
})
const messages = computed(() => events.filter(e => e.type === 'CHAT'))

// 요소 종류는 만든 이벤트에만 있으므로 요소 번호로 찾아 둔다.
const elementType = Object.fromEntries(events.filter(e => e.type === 'ELEMENT_CREATE').map(e => [e.el, e.payload.type]))

const nameOf = id => meeting.members[id] ?? `사용자 ${id}`
const timeOf = timeReader(events)
function describe(e) {
  if (!e) return '시작'
  if (e.type === 'CHAT') return `${nameOf(e.who)} 채팅`
  return `${nameOf(e.who)} ${TYPE_NAME[elementType[e.el]] ?? '요소'} ${KIND[e.type]}`
}

const stamp = computed(() => (current.value ? timeOf(current.value.at).text : '시작'))

// 메시지나 "현재로 돌아가기"로 옮기면 타임라인이 위치 변화를 보고 재생을 멈춘다.
function seek(seq) {
  pos.value = Math.max(0, Math.min(total, seq))
}
</script>

<template>
  <div class="replay canvas-page">
    <header class="replay-head">
      <h2>{{ meeting.title }}</h2>
      <small>복기 예시 · 서버 연동 전 예시 회의입니다</small>
    </header>

    <div class="replay-body">
      <section class="canvas dots" aria-label="회의 보드">
        <div class="replay-mode" role="status">
          <template v-if="history">
            <b>{{ stamp }}<small>읽기 전용</small></b>
            <button type="button" class="primary" @click="seek(total)">현재로 돌아가기</button>
          </template>
          <b v-else>현재 보드</b>
        </div>

        <p v-if="loadError || board.error" class="replay-error" role="alert">
          회의 기록을 다시 불러와 주세요. ({{ (loadError || board.error).message }})
        </p>

        <div class="scroller">
          <div class="board locked" :style="{ width: BOARD.width + 'px', height: BOARD.height + 'px' }">
            <p v-if="!board.list.length" class="empty">{{ history ? '이 시점에는 보드가 비어 있어요.' : '메모나 펜으로 회의를 시작해 보세요.' }}</p>
            <CanvasElement
              v-for="el in board.list"
              :key="el.id"
              :el="el"
              :class="{ focus: history && current?.el != null && String(current.el) === el.id }"
            />
          </div>
        </div>

        <ReplayTimeline v-model:pos="pos" v-model:unit="unit" :events="events" :describe="describe" />
      </section>

      <aside class="replay-chat" aria-label="회의 채팅">
        <h3>회의 채팅 <small>{{ messages.length }}</small></h3>
        <div class="replay-log">
          <div
            v-for="m in messages"
            v-show="m.seq <= pos"
            :key="m.seq"
            :class="['msg', { mine: m.who === meeting.me }]"
          >
            <i :class="['avatar', m.who === meeting.me ? 'blue' : 'yellow']" aria-hidden="true">{{ nameOf(m.who).slice(-2) }}</i>
            <div>
              <b>{{ nameOf(m.who) }}</b> <small>{{ timeOf(m.at).text }}</small>
              <button
                type="button"
                :class="['bubble', { focus: history && current?.seq === m.seq }]"
                :title="timeOf(m.at).text + ' 보드 보기'"
                @click="seek(m.seq)"
              >{{ m.payload.content }}</button>
            </div>
          </div>
        </div>
        <small class="hint">메시지를 누르면 당시 보드가 열려요</small>
      </aside>
    </div>
  </div>
</template>
