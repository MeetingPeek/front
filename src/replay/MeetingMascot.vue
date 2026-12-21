<script setup>
// 회의 캔버스 왼쪽 아래 파란 친구. prototype-site의 mascotArt(), pocketWatch(), pose()를 옮겼습니다.
// 자세(pose): sleep 실시간 보드에서 조는 중 / watch 과거 보드를 보는 중(회중시계) / left, right 타임라인을 넘기는 방향 / awake
// AI 캐치업 요약 패널은 AI 기능이 붙을 때 이 자리에서 연다. 지금은 그림만 있다.
defineProps({ pose: { type: String, default: 'sleep' } })
</script>

<template>
  <div class="helper">
    <div class="mascot" :data-pose="pose">
      <svg viewBox="0 0 200 200" aria-hidden="true" fill="#65bdf6" stroke="#08152d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
        <ellipse cx="100" cy="181" rx="81" ry="10" fill="#08152d" opacity=".13" stroke="none" />
        <g class="peek-head">
          <path d="M26 88C26 46 56 11 100 11S174 46 174 88Q175 148 100 148T26 88Z" />
          <g class="peek-lids" fill="none" stroke-width="8">
            <path d="M49 74q14 17 31 0M120 74q15 17 31 0" />
          </g>
          <g class="peek-eyes">
            <g fill="white" stroke-width="5">
              <circle cx="71" cy="68" r="24" /><circle cx="129" cy="70" r="24" />
            </g>
            <g class="peek-gaze">
              <g fill="#08152d" stroke="none"><circle cx="80" cy="78" r="12" /><circle cx="120" cy="80" r="12" /></g>
              <g fill="white" stroke="none"><circle cx="84" cy="74" r="3.5" /><circle cx="124" cy="76" r="3.5" /></g>
            </g>
          </g>
        </g>
        <g class="peek-sleep" stroke-width="6" fill="none">
          <path d="M143 40h15l-15 15h15M165 12h20l-20 20h20" />
        </g>
        <g class="peek-sheet">
          <path fill="#fffaf1" d="M12 103Q12 96 20 96H180Q188 96 188 104V164L158 193H20Q12 193 12 185Z" />
          <path fill="#ffdf75" d="M158 193V173Q158 164 168 164H188Z" />
          <path fill="none" stroke-width="8" d="M35 122l10 10 19-21M82 118h79M82 131h50M82 154h73M82 167h49" />
          <path class="last-tick" fill="none" stroke-width="8" d="M35 159l10 10 19-21" />
        </g>
        <g class="watch" fill="var(--sun)" stroke-width="6">
          <path d="M38 135Q7 196 61 186T98 125" fill="none" stroke-width="5" />
          <circle cx="100" cy="103" r="10" /><circle cx="100" cy="150" r="41" />
          <circle cx="100" cy="150" r="32" fill="#fffdf7" stroke-width="4" />
          <path d="M100 126v4m0 40v4m-24-24h4m40 0h4M100 135v15l14 8" fill="none" />
        </g>
        <g class="peek-hands" stroke-width="5">
          <path id="peek-paw" d="M24 98C12 97 14 79 30 82C51 76 59 104 46 105Q40 105 40 98Q38 110 29 104Q24 101 26 94" />
          <use href="#peek-paw" transform="translate(200 0) scale(-1 1)" />
        </g>
      </svg>
      <span>AI 캐치업</span>
    </div>
  </div>
</template>
