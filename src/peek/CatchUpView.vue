<script setup>
// 캐치업 요약 화면 (F-020). prototype-site의 peekCatchup()과 같은 흐름이다.
import { watch } from 'vue'
import { useCatchUp } from './catchUp.js'
import PeekSources from './PeekSources.vue'
import PeekStatus from './PeekStatus.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  timeOf: { type: Function, required: true },
})
const emit = defineEmits(['busy'])
const catchUp = useCatchUp(props.meetingId)
const RANGES = [['seen', '마지막으로 본 뒤'], ['all', '처음부터']]

watch(() => catchUp.result.status === 'loading', on => emit('busy', on), { immediate: true })
void catchUp.show()
</script>

<template>
  <div class="peek-range" role="group" aria-label="요약할 범위">
    <button v-for="[id, label] in RANGES" :key="id" type="button" :aria-pressed="catchUp.range === id"
      @click="catchUp.show(id)">{{ label }}</button>
  </div>
  <template v-if="catchUp.groups.length">
    <h3 v-if="catchUp.result.headline">{{ catchUp.result.headline }}</h3>
    <p class="peek-guide">누르면 그때의 대화와 보드로 이동해요.</p>
    <PeekSources :meeting-id="meetingId" :groups="catchUp.groups" :time-of="timeOf" />
  </template>
  <div v-else-if="catchUp.result.status === 'done'" class="peek-none" role="status">
    <h3>새로운 내용이 없어요</h3>
    <p>{{ catchUp.range === 'all' ? '아직 요약할 대화나 보드 변경이 없어요.' : '마지막으로 본 뒤 요약할 변경이 없어요.' }}</p>
  </div>
  <PeekStatus :loading="catchUp.result.status === 'loading'" :error="catchUp.result.error" @retry="catchUp.run()" />
  <button v-if="catchUp.stale" type="button" class="peek-outline peek-again" @click="catchUp.run()">그 뒤 내용까지 다시 요약</button>
</template>
