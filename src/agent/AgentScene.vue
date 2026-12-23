<script setup>
// 기다리는 화면(search)과 막힌 화면(lost)의 파란 친구. prototype-site/scenes.js의 character()를 옮겼습니다.
defineProps({ kind: { type: String, required: true } })
</script>

<template>
  <svg class="agent-scene" :class="kind" aria-hidden="true" viewBox="0 0 240 220" stroke="var(--ink)" stroke-width="5" fill="var(--sky)"
    stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="120" cy="196" rx="87" ry="11" fill="var(--ink)" stroke="none" opacity=".1" />
    <path d="M45 112C45 13 195 13 195 112Q202 194 120 193T45 112Z" />
    <g fill="white" stroke-width="4"><circle cx="92" cy="94" r="25" /><circle cx="148" cy="94" r="25" /></g>
    <g class="pupils" stroke="none" fill="var(--ink)">
      <circle cx="96" cy="96" r="13" /><circle cx="144" cy="96" r="13" />
      <g fill="white"><circle cx="100" cy="91" r="4" /><circle cx="148" cy="91" r="4" /></g>
    </g>
    <template v-if="kind === 'lost'">
      <ellipse cx="120" cy="128" rx="6" ry="8" fill="white" />
      <path fill="#fffaf0" d="M39 112l52 16 57-16 53 16v73l-53-16-57 16-52-16z" />
      <path d="M91 128v73m57-89v73" fill="none" opacity=".42" />
      <path fill="none" stroke-dasharray="5 8" d="M55 170Q63 120 95 160T168 146" />
      <path fill="var(--pink)" d="M178 142q-24 28 0 35 24-7 0-35Z" /><circle cx="178" cy="165" r="3" />
      <path d="M196 42q1-23 22-15t-7 32v6m0 13v1" fill="none" stroke-width="8" />
    </template>
    <template v-else>
      <path d="M111 125q9 10 18 0" fill="none" />
      <g class="glass">
        <path stroke-width="17" d="M182 123l36 37" />
        <circle cx="156" cy="93" r="42" fill="#fff" fill-opacity=".27" stroke-width="9" />
        <path stroke="white" fill="none" d="M131 87q2-11 15-15" />
      </g>
    </template>
    <path d="M52 133c-11-14 14-31 26-11 8 17-17 22-26 11Z" />
    <path d="M188 133c11-14-14-31-26-11-8 17 17 22 26 11Z" />
  </svg>
</template>
