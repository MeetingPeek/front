<script setup>
// 피크 화면이 함께 쓰는 대기와 실패 표시
defineProps({
  loading: { type: Boolean, default: false },
  waiting: { type: String, default: '회의 기록을 읽고 있어요…' },
  error: { type: String, default: '' },
})
defineEmits(['retry'])
</script>

<template>
  <p v-if="loading" class="peek-waiting" role="status">{{ waiting }}</p>
  <div v-else-if="error" class="peek-none" role="alert">
    <h3>답을 받지 못했어요</h3>
    <p>{{ error }}</p>
    <button type="button" class="peek-outline" @click="$emit('retry')">다시 시도</button>
  </div>
</template>
