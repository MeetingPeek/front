<!-- 아직 워크스페이스가 없는 사람에게만 보이는 체험 카드. 하나라도 생기면 저절로 사라진다. -->
<script setup>
import { computed } from 'vue'
import { useRoomStore } from '../chat/rooms.js'
import { episodeLocation, rememberOrigin } from './entry.js'
import clip from './clips/memo.mp4'

const rooms = useRoomStore()
const isNew = computed(() => rooms.loaded && !rooms.rooms.length)
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches
</script>

<template>
  <RouterLink v-if="isNew" class="tour-card" :to="episodeLocation('memo')" @click="rememberOrigin">
    <video :src="clip" muted loop playsinline :autoplay="!calm" aria-hidden="true" />
    <span class="tour-card-text">
      <b>지운 메모가 돌아오는 회의</b>
      <small>1분이면 끝나요. 체험용이라 실제 화면과 조금 달라요.</small>
      <span class="tour-card-go">▶ 직접 해보기</span>
    </span>
  </RouterLink>
</template>

<style scoped>
.tour-card{flex:none;display:flex;align-items:center;box-sizing:border-box;width:min(560px,100%);margin:var(--s4) auto 0;overflow:hidden;border:var(--edge);border-radius:18px;background:white;color:var(--ink);text-align:left;text-decoration:none;word-break:keep-all;transition:transform .15s,box-shadow .15s}
.tour-card:hover{transform:translate(-2px,-2px);box-shadow:5px 5px var(--ink)}
.tour-card:focus-visible{outline:2px solid var(--focus);outline-offset:3px}
.tour-card video{flex:0 0 46%;min-width:0;aspect-ratio:16/9;object-fit:cover;border-right:var(--edge);background:#e6f1fc}
.tour-card-text{display:grid;justify-items:start;gap:4px;padding:12px 18px}
.tour-card b{font-size:17px;letter-spacing:-.04em}
.tour-card small{color:var(--muted);font-size:13px;line-height:1.45}
.tour-card-go{margin-top:4px;padding:4px 12px;border:var(--edge);border-radius:99px;background:var(--sun);font-size:13px;font-weight:800}
@media(max-width:760px){.tour-card{flex-direction:column;align-items:stretch;width:min(340px,100%)}.tour-card video{flex:none;border-right:0;border-bottom:var(--edge)}}
@media(prefers-reduced-motion:reduce){.tour-card{transition:none}}
</style>
