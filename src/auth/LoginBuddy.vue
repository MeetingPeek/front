<script setup>
// 로그인 카드 위로 고개를 내미는 캐릭터. 눈동자가 포인터를 따라갑니다 (prototype-site/scenes.js).
import { ref, onMounted, onBeforeUnmount } from 'vue'

const pupils = ref(null)
function look(e) {
  const eyes = pupils.value
  if (!eyes) return
  const b = eyes.closest('svg').getBoundingClientRect()
  const dx = e.clientX - b.left - b.width / 2, dy = e.clientY - b.top - b.height * .44
  const scale = 9 / Math.max(50, Math.hypot(dx, dy))
  eyes.style.transform = `translate(${dx * scale}px,${dy * scale}px)`
}
onMounted(() => document.addEventListener('pointermove', look))
onBeforeUnmount(() => document.removeEventListener('pointermove', look))
</script>

<template>
  <svg class="scene login" aria-hidden="true" viewBox="0 0 240 220" stroke="var(--ink)" stroke-width="5"
    fill="var(--sky)" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="120" cy="196" rx="87" ry="11" fill="var(--ink)" stroke="none" opacity=".1" />
    <g class="buddy">
      <path d="M45 112C45 13 195 13 195 112Q202 194 120 193T45 112Z" />
      <g fill="white" stroke-width="4"><circle cx="92" cy="94" r="25" /><circle cx="148" cy="94" r="25" /></g>
      <g ref="pupils" class="pupils" stroke="none" fill="var(--ink)">
        <circle cx="96" cy="96" r="13" /><circle cx="144" cy="96" r="13" />
        <g fill="white"><circle cx="100" cy="91" r="4" /><circle cx="148" cy="91" r="4" /></g>
      </g>
      <path d="M111 125q9 10 18 0" fill="none" />
    </g>
  </svg>
</template>
