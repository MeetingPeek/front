<script setup>
import { computed, ref } from 'vue'
import events from './events.json'
import { replay } from './replay.js'
import logo from '../logo.png'

const step = ref(events.length)
const notes = computed(() => replay(events, step.value))
const messages = events.filter(event => event.type === 'CHAT')
const labels = ['회의 시작', '메모 생성', '첫 번째 채팅', '메모 이동', '두 번째 채팅', '메모 삭제']
</script>

<template>
  <header><img :src="logo" alt="">MeetingPeek <small>복기 예시</small></header>
  <main>
    <h1>회원가입 화면 회의</h1>
    <p>메시지를 선택하면 그때의 메모 위치를 볼 수 있어요.</p>
    <section>
      <div class="board" aria-label="읽기 전용 캔버스">
        <div v-for="note in notes" :key="note.id" class="note"
          :style="{left: note.x + '%', top: note.y + '%'}">{{ note.text }}</div>
        <span v-if="!notes.length">{{ step ? '메모가 삭제됐어요.' : '아직 메모가 없어요.' }}</span>
      </div>
      <aside>
        <h2>회의 채팅</h2>
        <button v-for="message in messages" :key="message.messageId"
          :aria-pressed="step === message.sequenceNo" @click="step = message.sequenceNo">
          <small>순번 {{ message.sequenceNo }}</small>{{ message.payload.text }}
        </button>
      </aside>
    </section>
    <footer>
      <button :disabled="!step" @click="step--">이전</button>
      <output aria-live="polite">{{ step }} / {{ events.length }}　{{ labels[step] }}</output>
      <button :disabled="step === events.length" @click="step++">다음</button>
      <button class="live" @click="step = events.length">현재로</button>
    </footer>
  </main>
</template>

<style>
* { box-sizing: border-box }
body { margin: 0; color: #0a1831; background: #fffdf7; font: 16px/1.55 Pretendard, 'Malgun Gothic', sans-serif }
header, footer { display: flex; align-items: center; gap: 12px }
header { background: white; padding: 14px 5%; border-bottom: 1px solid #dce2eb; font-size: 22px; font-weight: 800 }
img { width: 36px; border-radius: 10px }
small { display:block; font-size: 13px; color: #435673 }
main { width: min(92%, 1080px); margin: 5vh auto }
h1 { font-size: clamp(23px, 4vw, 32px); margin: 0 }
p { margin: 6px 0 22px; color: #52617b }
section { display: grid; grid-template-columns: 1fr 32%; background: white; border: 1px solid #ced6e1; border-radius: 18px; overflow: hidden }
.board { min-height: clamp(270px, 45vh, 560px); position: relative; display: grid; place-items: center; color: #53647c; background: radial-gradient(#c7ced4 1px, transparent 1px) 0 0 / 21px 21px }
.note { position: absolute; width: min(37%, 155px); aspect-ratio: 1.25; display: grid; place-items: center; transform: rotate(-3deg); font-weight: bold; color: #0a1831; background: #ffdf75; border: 2px solid; box-shadow: 3px 3px; border-radius: 6px }
aside { padding: 20px; border-left: 1px solid #dce2eb }
h2 { margin: 0 0 12px; font-size: 18px }
button { cursor: pointer; background: white; border: 1px solid #ced6e1; color: inherit; border-radius: 12px; padding: 10px 14px; font: inherit }
aside button { display: block; text-align: left; margin-top: 10px; width: 100% }
button:hover:enabled, button[aria-pressed=true] { background: #e1f3ff; border-color: #3476a6 }
button:disabled { opacity: .45; cursor: default }
footer { margin-top: 16px; flex-wrap: wrap }
output { flex: 1; text-align: center; font-weight: bold }
.live { background: #ffdf75; border: 2px solid; font-weight: bold }
@media (max-width: 680px) {
  section { grid-template-columns: 1fr }
  aside { border: 0; border-top: 1px solid #dce2eb; padding: 12px }
  output { order: -1; flex-basis: 100% }
  footer { justify-content: center }
}
</style>
