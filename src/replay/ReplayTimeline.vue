<script setup>
// 복기 타임라인 바: 넘기는 단위 토글, 재생/정지, 이전/다음, 순번 슬라이더.
// 예시 복기 화면(/replay)과 실제 회의 복기가 같이 쓴다. 위치(pos)와 단위(unit)는 부모가 들고 v-model로 맞춘다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UNITS, position, step } from './events.js'
import { timeReader } from './time.js'

const PLAY_MS = 1600 // prototype-site와 같은 재생 간격

const props = defineProps({
  events: { type: Array, required: true },
  pos: { type: Number, required: true },
  unit: { type: String, default: 'event' },
  // 이벤트 하나를 "지호 메모 추가"처럼 읽는 함수. 없으면 시작 표시만 한다.
  describe: { type: Function, default: e => (e ? `순번 ${e.seq}` : '시작') },
  // 실시간 보드인지. 실제 회의는 부모가 정한다(끝으로 옮겨도 "현재로 돌아가기"를 눌러야 실시간).
  // 정하지 않으면(예시 화면) 마지막 순번을 실시간으로 본다.
  live: { type: Boolean, default: undefined },
  // 회의 캔버스: 위쪽 노란 꼬다리로 바를 아래로 숨기고 다시 꺼낸다(v-model:tucked).
  collapsible: { type: Boolean, default: false },
  tucked: { type: Boolean, default: false },
})
const emit = defineEmits(['update:pos', 'update:unit', 'playing', 'update:tucked'])
// 숨겨진 동안 바 안의 버튼에 키보드 초점이 가지 않게 한다.
const hiddenAttrs = computed(() => (props.collapsible && props.tucked ? { inert: '' } : {}))

const timer = ref(null)
let ticking = null // 재생 중 내가 보낸 위치. 부모가 다른 곳으로 옮기면 재생을 멈춘다.

const total = computed(() => props.events.length)
const current = computed(() => props.events[props.pos - 1] ?? null)
const timeOf = computed(() => timeReader(props.events))
const stamp = computed(() => (current.value ? timeOf.value(current.value.at) : { date: '', time: '시작', text: '시작' }))
const progress = computed(() => (total.value ? props.pos / total.value : 0))

// 말풍선이 캔버스 밖으로 나가지 않는 최대 폭. 날짜와 시간이 한 줄에 안 들어가면 시간이 다음 줄로 내려간다.
const scrubber = ref(null)
const stampRoom = ref(null)
function fitStamp() {
  const area = scrubber.value?.closest('.canvas')?.getBoundingClientRect()
  if (!area) return
  const bar = scrubber.value.getBoundingClientRect()
  const center = bar.left + 8 + (bar.width - 16) * progress.value
  stampRoom.value = Math.max(0, 2 * (Math.min(center - area.left, area.right - center) - 8))
}
const isLive = computed(() => props.live ?? props.pos >= total.value)
// 프로토타입 paint(): 과거면 그 이벤트, 실시간이면 '현재'
const label = computed(() => `${position(props.events, props.unit, props.pos)} · ${isLive.value ? '현재' : props.describe(current.value)}`)

function stop() {
  clearInterval(timer.value)
  if (timer.value) emit('playing', false)
  timer.value = null
  ticking = null
}

function seek(seq) {
  stop()
  emit('update:pos', Math.max(0, Math.min(total.value, seq)))
}

function move(dir) {
  seek(step(props.events, props.unit, props.pos, dir))
}

// 프로토타입 play: 실시간이거나 끝이면 처음(1)부터, 아니면 다음 순번부터 한 칸씩
function togglePlay() {
  if (timer.value) return stop()
  let next = isLive.value || props.pos >= total.value ? 1 : props.pos + 1
  ticking = next
  emit('update:pos', next)
  if (next >= total.value) return
  emit('playing', true)
  timer.value = setInterval(() => {
    next += 1
    ticking = next
    emit('update:pos', next)
    if (next >= total.value) stop()
  }, PLAY_MS)
}

watch(() => props.pos, value => {
  if (timer.value && value !== ticking) stop()
})

watch(progress, fitStamp, { flush: 'post' })

onBeforeUnmount(stop)
defineExpose({ stop })
</script>

<template>
  <div class="timeline" :class="{ tucked: collapsible && tucked }">
    <!-- 사다리꼴 꼬다리: 바가 떠 있으면 바에 올렸을 때만 보이고, 숨겨져 있으면 늘 보인다 -->
    <button v-if="collapsible" type="button" class="timeline-tab" :aria-expanded="!tucked" aria-controls="timeline-controls"
      :aria-label="tucked ? '복기 바 보이기' : '복기 바 숨기기'" :title="tucked ? '복기 바 보이기' : '복기 바 숨기기'"
      @click="emit('update:tucked', !tucked)">
      <svg width="60" height="18" viewBox="0 0 60 18" aria-hidden="true">
        <path class="tab-shape" d="M1 18 L10 3.5 Q11.5 1 14.5 1 H45.5 Q48.5 1 50 3.5 L59 18" />
        <path class="tab-chevron" :d="tucked ? 'M24.5 12 L30 7 L35.5 12' : 'M24.5 7 L30 12 L35.5 7'" />
      </svg>
    </button>
    <div class="units" role="group" aria-label="넘기는 단위" v-bind="hiddenAttrs">
      <button
        v-for="(u, key) in UNITS"
        :key="key"
        type="button"
        :class="{ active: unit === key }"
        :aria-pressed="unit === key"
        :title="u.tip"
        @click="emit('update:unit', key)"
      >{{ u.label }}</button>
    </div>
    <div id="timeline-controls" class="timeline-controls" v-bind="hiddenAttrs">
      <button type="button" class="play" :disabled="!total" :aria-label="timer ? '정지' : '복기 재생'" :title="timer ? '정지' : '복기 재생'" @click="togglePlay">
        <svg v-if="timer" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>
        <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z" /></svg>
      </button>
      <button type="button" :disabled="!pos" :aria-label="'이전 ' + UNITS[unit].name" :title="'이전 ' + UNITS[unit].name" @click="move(-1)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <div ref="scrubber" class="scrubber">
        <input
          type="range"
          min="0"
          :max="total"
          step="1"
          :value="pos"
          :disabled="!total"
          aria-label="통합 이벤트 순번"
          :aria-valuetext="`${pos}/${total} · ${stamp.text} ${describe(current)}`"
          @pointerdown="fitStamp"
          @focus="fitStamp"
          @input="seek(+$event.target.value)"
        >
        <span class="stamp" :style="{ '--progress': progress, maxWidth: stampRoom == null ? null : stampRoom + 'px' }" aria-hidden="true">
          <span class="stamp-line"><span v-if="stamp.date">{{ stamp.date }}</span><span>{{ stamp.time }}</span></span>
        </span>
      </div>
      <button type="button" :disabled="pos >= total" :aria-label="'다음 ' + UNITS[unit].name" :title="'다음 ' + UNITS[unit].name" @click="move(1)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
      <b>{{ label }}</b>
    </div>
  </div>
</template>
