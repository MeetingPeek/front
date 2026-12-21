<script setup>
// 복기 타임라인 바: 넘기는 단위 토글, 재생/정지, 이전/다음, 순번 슬라이더.
// 예시 복기 화면(/replay)과 실제 회의 복기가 같이 쓴다. 위치(pos)와 단위(unit)는 부모가 들고 v-model로 맞춘다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { UNITS, position, step } from './events.js'

const PLAY_MS = 1200

const props = defineProps({
  events: { type: Array, required: true },
  pos: { type: Number, required: true },
  unit: { type: String, default: 'event' },
  // 이벤트 하나를 "지호 메모 추가"처럼 읽는 함수. 없으면 시작 표시만 한다.
  describe: { type: Function, default: e => (e ? `순번 ${e.seq}` : '시작') },
  // 마지막 순번에 있을 때 보이는 말. 예시 화면은 '현재', 실제 회의 복기는 '마지막 기록'.
  endLabel: { type: String, default: '현재' },
})
const emit = defineEmits(['update:pos', 'update:unit'])

const timer = ref(null)
let ticking = null // 재생 중 내가 보낸 위치. 부모가 다른 곳으로 옮기면 재생을 멈춘다.

const total = computed(() => props.events.length)
const current = computed(() => props.events[props.pos - 1] ?? null)
const timeOf = at => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
const stamp = computed(() => (current.value ? timeOf(current.value.at) : '시작'))
const label = computed(() => {
  const where = position(props.events, props.unit, props.pos)
  return `${where} · ${props.pos < total.value ? props.describe(current.value) : props.endLabel}`
})

function stop() {
  clearInterval(timer.value)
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

function togglePlay() {
  if (timer.value) return stop()
  let next = props.pos >= total.value ? 0 : props.pos
  ticking = next
  emit('update:pos', next)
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

onBeforeUnmount(stop)
defineExpose({ stop })
</script>

<template>
  <div class="timeline">
    <div class="units" role="group" aria-label="넘기는 단위">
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
    <button type="button" class="play" :disabled="!total" :aria-label="timer ? '정지' : '복기 재생'" :title="timer ? '정지' : '복기 재생'" @click="togglePlay">
      <svg v-if="timer" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>
      <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z" /></svg>
    </button>
    <button type="button" :disabled="!pos" :aria-label="'이전 ' + UNITS[unit].name" :title="'이전 ' + UNITS[unit].name" @click="move(-1)">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <div class="scrubber">
      <input
        type="range"
        min="0"
        :max="total"
        step="1"
        :value="pos"
        :disabled="!total"
        aria-label="통합 이벤트 순번"
        :aria-valuetext="`${pos}/${total} · ${stamp} ${describe(current)}`"
        @input="seek(+$event.target.value)"
      >
      <span class="stamp" :style="{ '--progress': total ? pos / total : 0 }" aria-hidden="true">{{ stamp }}</span>
    </div>
    <button type="button" :disabled="pos >= total" :aria-label="'다음 ' + UNITS[unit].name" :title="'다음 ' + UNITS[unit].name" @click="move(1)">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
    <b>{{ label }}</b>
  </div>
</template>
