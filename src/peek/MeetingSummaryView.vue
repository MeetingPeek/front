<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { summaryText, useMeetingSummary } from './meetingSummary.js'
import { usePeek } from './store.js'
import PeekSources from './PeekSources.vue'
import PeekStatus from './PeekStatus.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  timeOf: { type: Function, required: true },
  mode: { type: String, required: true },
})
const emit = defineEmits(['busy'])
const summary = useMeetingSummary(props.meetingId)
const peek = usePeek(props.meetingId)
const replay = useMeetingReplay(props.meetingId)
const shareText = inject('shareMeetingText')
const memo = inject('peekMemo')
const { saved, save } = inject('meetingMinutes')
const minutes = computed(() => props.mode === 'minutes')
const draft = computed(() => summary.drafts?.[props.mode])
const notes = computed(() => draft.value ? [
  { id: 'DECISION', title: '결정 사항', items: draft.value.decisions },
  { id: 'OPEN', title: '미해결 이슈', items: draft.value.issues },
] : [])
const text = computed(() => summary.result ? summaryText({ ...summary.result, ...draft.value }, minutes.value) : '')
const stale = computed(() => summary.result && replay.total > summary.result.untilSeq)
const previewing = ref(false)
const sharing = ref(false)
const saving = ref(false)
const feedback = ref('')
const error = ref('')
let active = true

watch(() => summary.loading, value => emit('busy', value), { immediate: true })
watch([text, () => replay.active], clearPreview)
onBeforeUnmount(() => {
  active = false
  clearPreview()
  emit('busy', false)
})

function clearPreview() {
  if (previewing.value) memo.clear()
  previewing.value = false
}

function run() {
  feedback.value = error.value = ''
  clearPreview()
  return summary.run()
}

function preview() {
  feedback.value = error.value = ''
  previewing.value = memo.preview(text.value)
  if (!previewing.value) error.value = '현재 보드에서 메모를 미리 볼 수 있어요.'
}

function addMemo() {
  if (!memo.approve()) {
    error.value = '현재 보드에 연결한 뒤 다시 추가해 주세요.'
    return
  }
  previewing.value = false
  error.value = ''
  feedback.value = '보드에 메모를 추가했어요.'
}

function openSources(item) {
  peek.startTour(item.sources.map(source => ({ text: item.summary, seq: source.seq })))
}

async function share() {
  if (!text.value || sharing.value) return
  error.value = feedback.value = ''
  sharing.value = true
  try {
    await shareText(text.value)
    if (active) feedback.value = '회의 채팅에 올렸어요.'
  } catch (failure) {
    if (active) error.value = failure.message
  } finally {
    if (active) sharing.value = false
  }
}

async function saveMinutes() {
  if (!text.value || text.value.length > 20_000 || saving.value) return
  const content = text.value
  error.value = feedback.value = ''
  saving.value = true
  try {
    await save(content)
    if (active) feedback.value = '회의록을 저장했어요. 회의 목록에서도 볼 수 있어요.'
  } catch (failure) {
    if (failure.status === 401) peek.expired = true
    else if (active) error.value = failure.message
  } finally {
    saving.value = false
  }
}

async function copy() {
  error.value = feedback.value = ''
  try {
    await navigator.clipboard.writeText(text.value)
    if (active) feedback.value = '회의록을 복사했어요.'
  } catch {
    if (active) error.value = '회의록을 복사하지 못했어요.'
  }
}
</script>

<template>
  <div class="peek-summary">
    <PeekStatus :loading="summary.loading" :error="summary.error" waiting="회의의 결정과 할 일을 정리하고 있어요…" @retry="run" />
    <button v-if="!summary.result && !summary.loading && !summary.error" type="button" class="peek-action" @click="run">
      {{ minutes ? '회의록 만들기' : '결정과 이슈 정리하기' }}
    </button>
    <template v-if="summary.result && !summary.loading">
      <p v-if="stale" class="peek-guide">정리 후 추가된 회의 기록이 있어요.</p>
      <p v-if="summary.result.limited" class="peek-guide">기록이 많아 최근 대화와 주요 안건을 중심으로 정리했어요.</p>
      <template v-if="minutes">
        <PeekSources v-if="summary.result.conclusion" :meeting-id="meetingId" :time-of="timeOf"
          :groups="[{ id: 'conclusion', title: '한 줄 결론', items: [summary.result.conclusion] }]" />
        <template v-if="summary.result.participants.length">
          <h4>기록에 참여한 사람</h4>
          <p class="peek-guide">{{ summary.result.participants.map(person => person.name).join(', ') }}</p>
        </template>
      </template>
      <section v-for="group in notes" :key="group.id">
        <h4 :data-kind="group.id">{{ group.title }}</h4>
        <p v-if="!group.items.length" class="peek-guide">회의 기록에서 찾지 못했어요.</p>
        <div v-for="(item, i) in group.items" :key="i" class="peek-note">
          <label class="peek-check">
            <input v-model="item.selected" type="checkbox" :aria-label="`${group.title} ${i + 1} 포함`">
          </label>
          <textarea v-model="item.summary" rows="2" maxlength="240" :aria-label="`${group.title} ${i + 1} 내용`" />
          <button type="button" class="peek-outline" @click="openSources(item)">근거</button>
        </div>
      </section>
      <section v-if="minutes">
        <h4>할 일</h4>
        <p v-if="!summary.result.tasks.length" class="peek-guide">회의 기록에서 찾지 못했어요.</p>
        <div v-for="(item, i) in summary.result.tasks" :key="i" class="peek-task">
          <b>{{ item.assignee?.name ?? '담당 미정' }}</b>
          <p>{{ item.summary }}</p>
          <button type="button" class="peek-outline" @click="openSources(item)">근거</button>
        </div>
      </section>
      <div v-if="previewing" class="peek-preview">
        <p class="peek-guide">점선 메모는 나에게만 보여요.</p>
        <button type="button" class="peek-action" @click="addMemo">메모 추가</button>
        <button type="button" class="peek-outline" @click="clearPreview">취소</button>
      </div>
      <p v-if="text.length > 4000" class="peek-guide">채팅에는 4,000자까지 올릴 수 있어요.</p>
      <p v-if="minutes && text.length > 20_000" class="peek-guide">회의록은 20,000자까지 저장할 수 있어요.</p>
      <p v-if="error" class="peek-share-error" role="alert">{{ error }}</p>
      <p v-if="feedback" class="peek-guide" role="status">{{ feedback }}</p>
      <div class="peek-summary-actions">
        <button v-if="!summary.error" type="button" class="peek-outline" :disabled="sharing || saving" @click="run">다시 정리</button>
        <template v-if="minutes">
          <button type="button" class="peek-outline" :disabled="!text" @click="copy">회의록 복사</button>
          <button type="button" class="peek-action" :disabled="!text || text.length > 20_000 || saving || text === saved" @click="saveMinutes">
            {{ saving ? '저장 중…' : text && text === saved ? '저장됨' : saved ? '다시 저장' : '회의록 저장' }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="peek-outline" :disabled="!text || replay.active || previewing" @click="preview">
            보드에 메모로
          </button>
          <button type="button" class="peek-outline" :disabled="sharing" @click="summary.prepareMinutes">회의록 만들기</button>
        </template>
        <button type="button" class="peek-action" :disabled="!text || text.length > 4000 || sharing" @click="share">
          {{ sharing ? '올리는 중…' : '채팅에 올리기' }}
        </button>
      </div>
    </template>
  </div>
</template>
