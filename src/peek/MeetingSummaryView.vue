<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { displayNickname } from '../app/nickname.js'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { summaryText, taskSummary, useMeetingSummary } from './meetingSummary.js'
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
].filter(group => group.items.length) : [])
const editing = ref(false)
const canEdit = computed(() => notes.value.length > 0)
const groups = computed(() => {
  const result = summary.result
  if (!result) return []
  const rows = []
  if (minutes.value && result.conclusion) {
    rows.push({ id: 'conclusion', title: '한 줄 결론', items: [result.conclusion] })
  }
  if (!editing.value) {
    for (const group of notes.value) {
      const items = group.items.filter(item => item.selected && item.summary.trim())
      if (items.length) rows.push({ ...group, items })
    }
  }
  if (minutes.value && result.tasks.length) {
    rows.push({
      id: 'tasks', title: '할 일',
      items: result.tasks.map(task => ({ ...task, summary: taskSummary(task) })),
    })
  }
  return rows
})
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
void summary.show()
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
  editing.value = false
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
    <template v-if="summary.result && !summary.loading">
      <p v-if="summary.result.limited" class="peek-guide">기록이 많아 최근 대화와 주요 안건을 중심으로 정리했어요.</p>
      <template v-if="groups.length">
        <p class="peek-guide">누르면 그때의 대화와 보드로 이동해요.</p>
        <PeekSources :meeting-id="meetingId" :groups="groups" :time-of="timeOf" />
      </template>
      <div v-else-if="!editing" class="peek-none" role="status">
        <h3>표시할 정리 내용이 없어요</h3>
        <p>{{ canEdit ? '내용 편집에서 표시할 항목을 선택할 수 있어요.' : '회의 기록에 정리할 결정이나 이슈가 아직 없어요.' }}</p>
      </div>
      <template v-if="minutes && summary.result.participants.length">
        <h4>기록에 참여한 사람</h4>
        <p class="peek-guide">{{ summary.result.participants.map(person => displayNickname(person.name)).join(', ') }}</p>
      </template>
      <template v-if="editing">
        <section v-for="group in notes" :key="group.id">
          <h4 :data-kind="group.id">{{ group.title }}</h4>
          <div v-for="(item, i) in group.items" :key="i" class="peek-note">
            <label class="peek-check">
              <input v-model="item.selected" type="checkbox" :aria-label="`${group.title} ${i + 1} 포함`">
            </label>
            <textarea v-model="item.summary" rows="2" maxlength="240" :aria-label="`${group.title} ${i + 1} 내용`" />
            <button type="button" class="peek-outline" @click="openSources(item)">근거</button>
          </div>
        </section>
      </template>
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
        <button v-if="canEdit" type="button" class="peek-outline" @click="editing = !editing">
          {{ editing ? '편집 완료' : '내용 편집' }}
        </button>
        <button v-if="!summary.error" type="button" class="peek-outline" :disabled="sharing || saving" @click="run">
          {{ stale ? '그 뒤 내용까지 다시 정리' : '다시 정리' }}
        </button>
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
    <PeekStatus :loading="summary.loading" :error="summary.error" @retry="run" />
  </div>
</template>
