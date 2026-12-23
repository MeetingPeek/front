<script setup>
// 길어질 수 있는 이름 한 줄. 평소에는 말줄임(…)이고, 올리거나 포커스가 가면 넘친 만큼만 옆으로 움직여 끝까지 보여 준다.
// 이름보다 넓은 영역(목록 줄, 버튼)에서 반응하게 하려면 그 요소에 data-slide-host를 붙인다. 없으면 이름 자신이 반응한다.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { nameSlide } from './slideName.js'
import './slide-name.css'

defineProps({ tag: { type: String, default: 'span' } })

const box = ref(null)
const text = ref(null)
const slide = ref(null) // 움직이는 중이면 { distance, seconds }
let host

function start() {
  if (slide.value) return
  slide.value = nameSlide(text.value.offsetWidth, box.value.clientWidth)
}
const stop = () => { slide.value = null }
// 마우스로 누른 뒤 남는 포커스에는 움직이지 않는다.
const focusIn = event => { if (event.target.matches(':focus-visible')) start() }
// 같은 줄 안의 버튼 사이를 오갈 때는 처음부터 다시 움직이지 않는다.
const focusOut = event => { if (!host.contains(event.relatedTarget)) stop() }
const listeners = { mouseenter: start, mouseleave: stop, focusin: focusIn, focusout: focusOut }

onMounted(() => {
  host = box.value.closest('[data-slide-host]') ?? box.value
  for (const [type, listener] of Object.entries(listeners)) host.addEventListener(type, listener)
})
onBeforeUnmount(() => {
  for (const [type, listener] of Object.entries(listeners)) host.removeEventListener(type, listener)
})
</script>

<template>
  <component :is="tag" ref="box" class="slide-name" :class="{ sliding: slide }"
    :style="slide && { '--slide': `${-slide.distance}px`, '--slide-time': `${slide.seconds}s` }"><span ref="text"><slot /></span></component>
</template>
