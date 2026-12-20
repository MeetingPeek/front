<!-- 검색 결과가 없을 때 그림. prototype-site/scenes.js의 character('search')와 vignette()를 옮겼습니다. -->
<script setup>
defineEmits(['clear'])
</script>

<template>
  <div class="vignette">
    <svg class="scene search" aria-hidden="true" viewBox="0 0 240 220" stroke="var(--ink)" stroke-width="5" fill="var(--sky)" stroke-linecap="round" stroke-linejoin="round">
      <ellipse cx="120" cy="196" rx="87" ry="11" fill="var(--ink)" stroke="none" opacity=".1" />
      <g class="buddy">
        <path d="M45 112C45 13 195 13 195 112Q202 194 120 193T45 112Z" />
        <g fill="white" stroke-width="4"><circle cx="92" cy="94" r="25" /><circle cx="148" cy="94" r="25" /></g>
        <g class="pupils" stroke="none" fill="var(--ink)">
          <circle cx="96" cy="96" r="13" /><circle cx="144" cy="96" r="13" />
          <g fill="white"><circle cx="100" cy="91" r="4" /><circle cx="148" cy="91" r="4" /></g>
        </g>
        <path d="M111 125q9 10 18 0" fill="none" />
      </g>
      <g class="glass">
        <path stroke-width="17" d="M182 123l36 37" />
        <circle cx="156" cy="93" r="42" fill="#fff" fill-opacity=".27" stroke-width="9" />
        <path stroke="white" fill="none" d="M131 87q2-11 15-15" />
      </g>
      <g class="paws">
        <path d="M52 133c-11-14 14-31 26-11 8 17-17 22-26 11Z" />
        <path d="M188 133c11-14-14-31-26-11-8 17 17 22 26 11Z" />
      </g>
    </svg>
    <h3>검색 결과가 없어요.</h3>
    <button type="button" class="outline" @click="$emit('clear')">검색어 지우기</button>
  </div>
</template>
