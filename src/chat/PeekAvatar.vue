<script setup>
// 채팅용 작은 피크 얼굴. 회의 화면의 파란 친구(replay/MeetingMascot.vue)와 같은 머리와 눈.
</script>

<template>
  <span class="peek-avatar" aria-hidden="true">
    <svg viewBox="18 3 164 153" fill="#65bdf6" stroke="#08152d" stroke-width="7" stroke-linejoin="round">
      <path d="M26 88C26 46 56 11 100 11S174 46 174 88Q175 148 100 148T26 88Z" />
      <g fill="white" stroke-width="5"><circle cx="71" cy="68" r="24" /><circle cx="129" cy="70" r="24" /></g>
      <g fill="#08152d" stroke="none"><circle cx="80" cy="78" r="12" /><circle cx="120" cy="80" r="12" /></g>
      <g fill="white" stroke="none"><circle cx="84" cy="74" r="3.5" /><circle cx="124" cy="76" r="3.5" /></g>
    </svg>
  </span>
</template>
