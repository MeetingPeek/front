<!-- 첫 메시지 전 채팅의 파란 친구. prototype-site/scenes.js의 character('plane')를 옮겼습니다.
     입력창에 글자가 있으면(.ready) 종이비행기를 들어 올리고, 첫 메시지를 보내면 ChatPanel이 날려 보낸다. -->
<template>
  <svg class="scene plane" aria-hidden="true" viewBox="0 0 240 220" stroke="var(--ink)" stroke-width="5" fill="var(--sky)" stroke-linecap="round" stroke-linejoin="round">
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
    <g class="airmail">
      <path fill="white" d="M65 130l154-55-61 102-32-28-18 18 1-24z" />
      <path fill="#d3efff" d="M109 143l110-68-93 74-18 18z" />
    </g>
    <g class="paws">
      <path d="M52 133c-11-14 14-31 26-11 8 17-17 22-26 11Z" />
      <path d="M188 133c11-14-14-31-26-11-8 17 17 22 26 11Z" />
    </g>
  </svg>
</template>
