<script setup>
// 체험 한 편이 펼쳐지는 무대. 안쪽은 play.js가 각본대로 바꾸므로 여기서는 틀만 그린다.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { play } from './play.js'
import { takeOrigin } from './entry.js'

const props = defineProps({ episode: { type: String, required: true } })
const emit = defineEmits(['exit', 'start', 'more', 'done'])
const stage = ref(null)
let stop

onMounted(() => {
  const el = stage.value
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches
  const from = takeOrigin()
  document.documentElement.style.overflow = 'hidden'
  // 누른 카드 자리에서 화면이 펼쳐진다.
  if (from && !calm) {
    el.style.clipPath = from
    el.getBoundingClientRect()
    el.style.clipPath = 'inset(0 round 0)'
  }
  stop = play(el, props.episode, {
    calm, onExit: () => emit('exit'), onStart: () => emit('start'), onMore: () => emit('more'), onDone: () => emit('done'),
  })
  el.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  stop?.()
  document.documentElement.style.overflow = ''
})
</script>

<template>
  <section id="tour" ref="stage" class="tour" tabindex="-1" aria-label="1분 체험">
  <header class="bar"><div class="name"><b id="title"></b><em>체험용이라 실제 화면과 조금 달라요</em></div><div class="steps" id="steps" aria-hidden="true"></div><button type="button" class="out" id="out">나가기 ✕</button></header>
    <div class="lobby" id="lobby">
      <div class="rooms" id="rooms"></div><aside class="people" id="people"></aside>
      <div id="hello" aria-live="polite"></div><div class="peek" id="guide" aria-hidden="true"></div>
    </div>
    <div class="stage dots" id="stage">
      <div class="sheet" id="board"><svg id="lines" aria-hidden="true"></svg></div>
      <div class="stamp" id="stamp"></div>
      <div class="line" id="line"><div class="track" id="track" role="slider" tabindex="0" aria-label="회의 되감기" aria-valuemin="0" aria-valuemax="7"><i id="fill"></i><span class="knob" id="knob"></span></div><time id="time">지금</time></div>
      <div id="bubble" aria-live="polite"></div>
      <button type="button" class="peek" id="peek" aria-label="피크">
        <svg viewBox="0 0 200 160" fill="#65bdf6" stroke="#08152d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M26 88C26 46 56 11 100 11S174 46 174 88Q175 148 100 148T26 88Z"/><g fill="#fff" stroke-width="5"><circle cx="71" cy="70" r="25"/><circle cx="129" cy="70" r="25"/></g><g class="gaze" id="gaze" stroke="none"><g fill="#08152d"><circle cx="71" cy="70" r="12"/><circle cx="129" cy="70" r="12"/></g><g fill="#fff"><circle cx="75" cy="66" r="3.5"/><circle cx="133" cy="66" r="3.5"/></g></g></svg>
      </button>
      <svg class="ghost" id="ghost" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 2-3 6z" fill="#0a1831" stroke="#fff" stroke-width="1.5"/></svg>
    </div>
    <aside class="chat"><div class="log" id="log"></div><button type="button" class="write" id="write" data-empty="메시지 입력..."><span id="draft">메시지 입력...</span><i>↑</i></button></aside>
  </section>
</template>
