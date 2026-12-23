<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { displayNickname } from '../app/nickname.js'
import ChatIcon from '../chat/ChatIcon.vue'
import ProofreadControl from '../ai/ProofreadControl.vue'
import { createMeeting, deleteMeeting, listMeetings, renameMeeting } from './api.js'
import { seenSaved } from '../peek/store.js'
import './meeting.css'

const props = defineProps({
  roomId: { type: Number, required: true },
  token: { type: String, required: true },
  userId: { type: Number, required: true },
  isWorkspaceOwner: { type: Boolean, default: false },
})
const emit = defineEmits(['expired', 'workspace-changed'])
const router = useRouter()
const meetings = ref([])
const loading = ref(true)
const listError = ref('')
const dialog = ref(null)
const action = ref('create')
const selected = ref(null)
const title = ref('')
const submitError = ref('')
const busy = ref(false)
const minutesDialog = ref(null)
const minutesMeeting = ref(null)
let active = true

const labels = { create: '새 회의', rename: '회의 제목 수정', delete: '회의 삭제' }
const actionLabel = computed(() => labels[action.value])
const editedTitle = computed(() => title.value.trim())
const updatedFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
// 다른 사람이 바꾼 것만 센 개수(back이 계산). 누르면 회의에 들어가면서 캐치업이 열린다.
const catchUpLocation = meetingId => ({ ...meetingLocation(meetingId), query: { peek: 'catch-up' } })
const unreadText = count => (count > 999 ? '999+' : count)
const meetingLocation = meetingId => ({ name: 'workspace-meeting', params: { id: props.roomId, meetingId } })

function handleError(error, target) {
  if (error.status === 401) emit('expired')
  else target.value = error.message
  if (['WORKSPACE_ACCESS_DENIED', 'WORKSPACE_NOT_FOUND', 'MEETING_NOT_OWNER'].includes(error.code)) {
    emit('workspace-changed')
  }
}

async function refresh() {
  loading.value = true
  listError.value = ''
  try {
    await seenSaved()
    if (!active) return
    const data = await listMeetings(props.token, props.roomId)
    if (active) meetings.value = data
  } catch (error) {
    if (active) handleError(error, listError)
  } finally {
    if (active) loading.value = false
  }
}

async function openDialog(kind, meeting = null) {
  action.value = kind
  selected.value = meeting
  title.value = meeting?.title ?? ''
  submitError.value = ''
  await nextTick()
  if (active) dialog.value.showModal()
}

async function openMinutes(meeting) {
  minutesMeeting.value = meeting
  await nextTick()
  if (active) minutesDialog.value.showModal()
}

async function submit() {
  if (busy.value || (action.value !== 'delete' && !editedTitle.value)) return
  busy.value = true
  submitError.value = ''
  try {
    if (action.value === 'create') {
      const meeting = await createMeeting(props.token, props.roomId, editedTitle.value)
      if (!active) return
      dialog.value.close()
      await router.push(meetingLocation(meeting.meetingId))
    } else {
      const id = selected.value.meetingId
      if (action.value === 'delete') await deleteMeeting(props.token, props.roomId, id)
      else await renameMeeting(props.token, props.roomId, id, editedTitle.value)
      if (!active) return
      dialog.value.close()
      await refresh()
    }
  } catch (error) {
    if (!active) return
    handleError(error, submitError)
    if (error.code === 'MEETING_NOT_FOUND') void refresh()
  } finally {
    busy.value = false
  }
}

onMounted(refresh)
onBeforeUnmount(() => { active = false })
</script>

<template>
  <section class="meeting-list" aria-labelledby="meeting-list-heading">
    <header class="meeting-list-heading">
      <h2 id="meeting-list-heading">회의 <span v-if="!loading && !listError">{{ meetings.length }}</span></h2>
      <button type="button" class="chat-primary" @click="openDialog('create')">
        <ChatIcon name="plus" />새 회의
      </button>
    </header>
    <p v-if="loading" class="meeting-list-status" role="status">회의 목록을 불러오는 중…</p>
    <div v-else-if="listError" class="meeting-list-status">
      <p class="dialog-error" role="alert">{{ listError }}</p>
      <button type="button" class="chat-outline" @click="refresh">다시 불러오기</button>
    </div>
    <div v-else-if="!meetings.length" class="meeting-list-empty">
      <span class="meeting-empty-mark"><ChatIcon name="board" /></span>
      <p>새 회의에서 첫 아이디어를 펼쳐보세요.</p>
    </div>
    <ul v-else class="meeting-rows">
      <li v-for="meeting in meetings" :key="meeting.meetingId">
        <!-- 제목 링크가 줄 전체를 덮고, 나머지 버튼은 링크 위에서 각각 눌린다. -->
        <div class="meeting-row-main">
          <RouterLink :to="meetingLocation(meeting.meetingId)" class="meeting-row-link">
            <ChatIcon name="board" />
            <span class="meeting-row-title" :title="meeting.title">{{ meeting.title }}</span>
          </RouterLink>
          <RouterLink v-if="meeting.unreadCount" :to="catchUpLocation(meeting.meetingId)" class="meeting-unread"
            :aria-label="`${meeting.title}, 못 본 변경 ${meeting.unreadCount}개, 들어가서 캐치업 보기`" title="들어가서 캐치업 보기">
            못 본 변경 <b>{{ unreadText(meeting.unreadCount) }}</b>
          </RouterLink>
          <div class="meeting-row-meta">
            <button v-if="meeting.minutes" type="button" class="chat-outline meeting-minutes-button"
              :aria-label="meeting.title + ' 회의록 보기'" @click="openMinutes(meeting)">회의록</button>
            <span v-if="meeting.creatorNickname != null">{{ displayNickname(meeting.creatorNickname) }}</span>
            <time :datetime="meeting.updatedAt">{{ updatedFormat.format(new Date(meeting.updatedAt)) }}</time>
          </div>
        </div>
        <div v-if="isWorkspaceOwner || meeting.creatorId === userId" class="meeting-row-actions">
          <button type="button" class="chat-quiet" :aria-label="meeting.title + ' 제목 수정'"
            title="제목 수정" @click="openDialog('rename', meeting)"><ChatIcon name="pen" /></button>
          <button type="button" class="chat-quiet meeting-delete-icon" :aria-label="meeting.title + ' 삭제'"
            title="회의 삭제" @click="openDialog('delete', meeting)"><ChatIcon name="trash" /></button>
        </div>
      </li>
    </ul>

    <dialog ref="minutesDialog" class="chat-dialog meeting-minutes-dialog" aria-labelledby="meeting-minutes-heading">
      <h2 id="meeting-minutes-heading">{{ minutesMeeting?.title }} 회의록</h2>
      <p class="meeting-minutes-content">{{ minutesMeeting?.minutes }}</p>
      <div class="dialog-actions">
        <button type="button" class="chat-outline" autofocus @click="minutesDialog.close()">닫기</button>
      </div>
    </dialog>

    <dialog ref="dialog" class="chat-dialog" aria-labelledby="meeting-dialog-heading"
      @cancel="busy && $event.preventDefault()">
      <h2 id="meeting-dialog-heading">{{ actionLabel }}</h2>
      <form class="workspace-form" @submit.prevent="submit">
        <p v-if="action === 'delete'">‘{{ selected?.title }}’ 회의와 해당 회의의 기록을 삭제할까요?</p>
        <template v-else>
          <label for="meeting-title">회의 제목</label>
          <div class="proofread-field">
            <input id="meeting-title" v-model="title" required maxlength="150" placeholder="예: 주간 회의"
              :readonly="busy" autofocus>
            <ProofreadControl v-model="title" :token="token" :max-length="150" :blocked="busy" />
          </div>
        </template>
        <p v-if="submitError" class="dialog-error" role="alert">{{ submitError }}</p>
        <div class="dialog-actions">
          <button type="button" class="chat-outline" :disabled="busy" @click="dialog.close()">취소</button>
          <button v-if="action === 'delete'" class="danger-button" :disabled="busy">삭제</button>
          <button v-else class="chat-primary" :disabled="busy || !editedTitle || (action === 'rename' && editedTitle === selected?.title)">
            {{ action === 'create' ? '만들기' : '저장' }}
          </button>
        </div>
      </form>
    </dialog>
  </section>
</template>
