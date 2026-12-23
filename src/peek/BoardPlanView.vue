<script setup>
// 보드에 정리 화면. 말로 주고받은 기록과 버튼이 있고, 초안 자체는 보드 위에 점선으로 뜬다(BoardDrafts.vue).
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { sourceGroups } from './ask.js'
import { useBoardPlan } from './boardPlan.js'
import PeekSources from './PeekSources.vue'
import PeekStatus from './PeekStatus.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  timeOf: { type: Function, required: true },
})
const emit = defineEmits(['busy'])
const plan = useBoardPlan(props.meetingId)
const describeSource = inject('peekDescribeSource')
const root = ref(null)
const lastId = computed(() => plan.thread.at(-1)?.id)

async function toBottom() {
  await nextTick()
  const body = root.value?.closest('.peek-body')
  if (body) body.scrollTop = body.scrollHeight
}

watch(() => plan.loading, on => emit('busy', on), { immediate: true })
watch(() => plan.thread.map(item => item.status).join(), toBottom)
onMounted(toBottom)
onBeforeUnmount(() => emit('busy', false))
</script>

<template>
  <div ref="root">
    <div role="log" aria-label="피크와 정리한 기록">
      <div v-if="!plan.thread.length" class="peek-none"><p>결정과 할 일을 점선으로 먼저 그려 보고, 마음에 들면 보드에 넣어요.</p></div>
      <template v-for="item in plan.thread" :key="item.id">
        <p v-if="item.userText" class="peek-q">{{ item.userText }}</p>
        <template v-if="item.status === 'done'">
          <p class="peek-a">{{ item.reply }}</p>
          <PeekSources v-if="item.sources.length" :meeting-id="meetingId" :time-of="timeOf"
            :groups="sourceGroups(item.sources, describeSource)" />
        </template>
        <p v-else-if="item.status === 'stopped'" class="peek-guide">직접 마무리해서 이 요청은 멈췄어요.</p>
        <PeekStatus v-else-if="item.status === 'loading' || item.id === lastId" :loading="item.status === 'loading'"
          waiting="보드에 놓을 초안을 준비하고 있어요…" :error="plan.error" @retry="plan.retry()" />
        <p v-else class="peek-guide">답을 받지 못했어요.</p>
      </template>
    </div>
    <p v-if="plan.drafts.length" class="peek-guide peek-plan-tip">끌어서 옮기고, 더블클릭해 고치고, X로 빼거나 아래에 말로 적어 주세요.</p>
    <div class="peek-summary-actions">
      <template v-if="plan.drafts.length">
        <button type="button" class="peek-action" @click="plan.commit()">보드에 넣기 {{ plan.drafts.length }}</button>
        <button type="button" class="peek-outline" @click="plan.cancel()">취소</button>
      </template>
      <template v-else-if="!plan.loading">
        <button type="button" class="peek-outline" @click="plan.send('')">초안 만들기</button>
        <button v-if="plan.hasRecentCommit" type="button" class="peek-outline" @click="plan.undoLastCommit()">되돌리기</button>
      </template>
    </div>
  </div>
</template>
