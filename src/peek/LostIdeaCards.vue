<script setup>
// 지운 요소 카드. prototype-site의 lostCards()와 같다. 버린 아이디어 목록과 질문 답변이 함께 쓴다.
import { inject, ref } from 'vue'
import { COLORS } from '../canvas/schema.js'
import { short, useAsk, whyDeletedQuestion } from './ask.js'
import { useLostIdeas } from './lostIdeas.js'
import { usePeek } from './store.js'
import PeekIcon from './PeekIcon.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  items: { type: Array, required: true }, // lostIdeas.js의 카드
  timeOf: { type: Function, required: true },
  showWhy: { type: Boolean, default: false },
})
const peek = usePeek(props.meetingId)
const ask = useAsk(props.meetingId)
const lost = useLostIdeas(props.meetingId)
const { canRestore, restoreDeleted } = inject('peekRestore')
const deletedBy = inject('peekDeletedBy')
const feedback = ref('')
const error = ref('')

// 지우기 직전 보드로 가서 그 요소를 골라 보여 준다.
function seeThen(item) {
  peek.startTour([{ text: `지우기 전의 ‘${short(item.label)}’`, seq: Math.max(0, item.seq - 1), selectEl: item.elementId }])
}

function restore(item, e) {
  feedback.value = error.value = ''
  if (!restoreDeleted(item.event)) {
    error.value = '가져오지 못했어요. 보드 연결을 확인하고 다시 시도해 주세요.'
    return
  }
  // 누른 버튼이 사라지므로 포커스를 패널로 옮긴다. 그대로 두면 다음 키가 보드 단축키로 간다.
  e.currentTarget.closest('.peek-panel')?.focus({ preventScroll: true })
  lost.markRestored(item.seq)
  feedback.value = '보드로 다시 가져왔어요.'
}

function askWhy(item) {
  void ask.why(item.elementId, whyDeletedQuestion(item))
  peek.show('ask')
}
</script>

<template>
  <div>
    <div v-for="item in items" :key="item.seq" class="lost-card">
      <div class="lost-memo" :style="{ background: COLORS[item.fill] ?? 'white' }"><span>{{ item.label }}</span></div>
      <div class="lost-info">
        <small>{{ timeOf(item.at) }} {{ deletedBy(item.event) }} 지움</small>
        <p v-if="item.reason">{{ item.reason }}</p>
        <div class="lost-actions">
          <button type="button" class="peek-outline" @click="seeThen(item)">그때 보기</button>
          <small v-if="lost.isRestored(item.seq)">보드에 있어요</small>
          <button v-else type="button" class="peek-action" :disabled="!canRestore" @click="restore(item, $event)">
            <PeekIcon d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />현재로 가져오기
          </button>
          <button v-if="showWhy" type="button" class="peek-outline" @click="askWhy(item)">지운 이유</button>
        </div>
      </div>
    </div>
    <p v-if="items.length && !canRestore" class="peek-guide lost-note">보드에 다시 연결되면 가져올 수 있어요.</p>
    <p v-if="error" class="peek-share-error lost-note" role="alert">{{ error }}</p>
    <p class="peek-guide lost-note" role="status">{{ feedback }}</p>
  </div>
</template>
