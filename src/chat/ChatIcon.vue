<script setup>
defineProps({ name: { type: String, required: true } })
const paths = {
  chat: 'M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 3V5a2 2 0 0 1 2-2ZM8 8h8m-8 5h5',
  send: 'M12 20V4m-7 7 7-7 7 7',
  plus: 'M12 5v14M5 12h14',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  board: 'M3 4h18v14H3z M3 9h18M10 9v9M8 21h8',
  back: 'm15 6-6 6 6 6',
  pen: 'm4 16 11-11a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20H4v-4Zm9-9 4 4',
  trash: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  plane: 'm2 9 20-6-6 19-5-9-9-4Zm9 4L22 3',
}
</script>

<template>
  <svg class="chat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>

<style scoped>
.chat-icon { width: 20px; height: 20px; flex: none; }
</style>
