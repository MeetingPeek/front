<script setup>
// 질문과 답변 화면. prototype-site의 peekThread()와 같은 흐름이다. 질문은 패널 아래 입력창이나 보드 우클릭 메뉴에서 들어온다.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { sourceGroups, useAsk } from './ask.js'
import { matchDeletedCards } from './lostIdeas.js'
import LostIdeaCards from './LostIdeaCards.vue'
import PeekSources from './PeekSources.vue'
import PeekStatus from './PeekStatus.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  timeOf: { type: Function, required: true },
})
const emit = defineEmits(['busy'])
const ask = useAsk(props.meetingId)
const replay = useMeetingReplay(props.meetingId)
const describeSource = inject('peekDescribeSource')
const root = ref(null)
// 다시 시도는 마지막으로 실패한 질문에만 둔다.
const lastFailed = computed(() => ask.thread.findLast(item => item.status === 'error')?.id)

async function toBottom() {
  await nextTick()
  const body = root.value?.closest('.peek-body')
  if (body) body.scrollTop = body.scrollHeight
}

watch(() => ask.loading, on => emit('busy', on), { immediate: true })
watch(() => ask.thread.map(item => item.status).join(), toBottom)
onMounted(toBottom)
onBeforeUnmount(() => emit('busy', false))
</script>

<template>
  <div ref="root" role="log" aria-label="피크와 나눈 질문">
    <div v-if="!ask.thread.length" class="peek-none"><p>이 회의에서 궁금한 걸 물어보세요.</p></div>
    <template v-for="item in ask.thread" :key="item.id">
      <p class="peek-q">{{ item.question }}</p>
      <template v-if="item.status === 'done'">
        <p class="peek-a">{{ item.answer.answer }}</p>
        <LostIdeaCards v-if="item.answer.deletedItems?.length" :meeting-id="meetingId" :time-of="timeOf"
          :items="matchDeletedCards(item.answer.deletedItems, replay.events)" :show-why="false" />
        <PeekSources v-if="item.answer.sources?.length" :meeting-id="meetingId" :time-of="timeOf"
          :groups="sourceGroups(item.answer.sources, describeSource)" />
        <p v-if="item.answer.status === 'NOT_FOUND'" class="peek-guide">회의 채팅이나 보드에 나온 말로 물어보면 더 잘 찾아요.</p>
      </template>
      <PeekStatus v-else-if="item.status === 'loading' || item.id === lastFailed" :loading="item.status === 'loading'"
        waiting="회의 기록을 찾아보고 있어요…" :error="item.error" @retry="ask.retry()" />
      <p v-else class="peek-guide">답을 받지 못했어요.</p>
    </template>
  </div>
</template>
