<script setup>
// 프로토타입의 떠 있는 도구 막대. 선택된 도구는 노란 배경입니다.
// 메모, 표, 도형, 화살표는 더블클릭하면 고정되어 이어서 만들 수 있고, 버튼에 자물쇠가 붙습니다.
import { TOOLS } from './tools.js'

defineProps({ tool: { type: String, required: true }, locked: Boolean })
const emit = defineEmits(['pick', 'lock'])
</script>

<template>
  <div class="tools" role="toolbar" aria-label="캔버스 도구">
    <button
      v-for="t in TOOLS"
      :key="t.id"
      type="button"
      :class="{ active: tool === t.id }"
      :aria-pressed="tool === t.id"
      :aria-label="`${t.label} (${t.key})${tool === t.id && locked ? ', 고정됨' : ''}`"
      :title="`${t.label} (${t.key})${t.once ? ' · 더블클릭하면 고정' : ''}`"
      @click="emit('pick', t.id)"
      @dblclick="t.once && emit('lock', t.id)"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="t.icon" /></svg>
      <svg v-if="tool === t.id && locked" class="tool-lock" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3" /></svg>
    </button>
  </div>
</template>
