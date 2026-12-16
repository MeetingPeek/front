<script setup>
defineProps({ modelValue: { type: String, required: true } })
defineEmits(['update:modelValue'])

const tools = [
  { id: 'select', label: '선택', key: 'V' },
  { id: 'memo', label: '메모', key: 'M' },
  { id: 'rect', label: '사각형', key: 'R' },
  { id: 'ellipse', label: '원', key: 'O' },
  { id: 'pen', label: '펜', key: 'P' },
  { id: 'eraser', label: '지우개', key: 'E' },
]
</script>

<template>
  <div class="toolbar" role="toolbar" aria-label="캔버스 도구">
    <button
      v-for="t in tools"
      :key="t.id"
      type="button"
      :aria-pressed="modelValue === t.id"
      :title="`${t.label} (${t.key})`"
      @click="$emit('update:modelValue', t.id)"
    >
      {{ t.label }}<kbd>{{ t.key }}</kbd>
    </button>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  gap: 4px;
  padding: 6px;
  background: #fff;
  border: 1px solid #d9dee8;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgb(10 24 49 / 8%);
}
button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #0a1831;
  font: inherit;
  cursor: pointer;
}
button:hover { background: #f0f3f8 }
button[aria-pressed='true'] { background: #0a1831; color: #fff }
kbd {
  font: 11px ui-monospace, monospace;
  opacity: 0.55;
}
</style>
