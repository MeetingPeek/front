<script setup>
// 프로토타입의 떠 있는 도구 막대. 선택된 도구는 노란 배경입니다.
import { TOOLS } from './tools.js'

const tool = defineModel({ type: String, required: true })
</script>

<template>
  <div class="tools" role="toolbar" aria-label="캔버스 도구">
    <button
      v-for="t in TOOLS"
      :key="t.id"
      type="button"
      :class="{ active: tool === t.id }"
      :aria-pressed="tool === t.id"
      :aria-label="`${t.label} (${t.key})`"
      :title="`${t.label} (${t.key})`"
      @click="tool = t.id"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="t.icon" /></svg>
    </button>
  </div>
</template>
