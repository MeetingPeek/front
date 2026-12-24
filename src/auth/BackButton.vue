<script setup>
defineProps({ label: { type: String, required: true } })
</script>

<template>
  <button type="button" class="back">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    {{ label }}
  </button>
</template>
