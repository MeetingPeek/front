<script setup>
import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { createRoom, issueInvite, listMembers, listRooms } from './api.js'
import ChatIcon from './ChatIcon.vue'
import ChatPanel from './ChatPanel.vue'
import MeetingList from '../meeting/MeetingList.vue'
import MeetingBoard from '../meeting/MeetingBoard.vue'
import logo from '../logo.png'
import './chat.css'

const CanvasView = defineAsyncComponent(() => import('../canvas/CanvasView.vue'))
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const rooms = ref([])
const members = ref([])
const loading = ref(true)
const listError = ref('')
const memberError = ref('')
const showMembers = ref(false)
const dialog = ref(null)
const action = ref('')
const name = ref('')
const inviteLink = ref('')
const inviteExpiry = ref('')
const copied = ref(false)
const actionError = ref('')
const busy = ref(false)
let memberRequest = 0

const roomId = computed(() => Number(route.params.id))
const meetingId = computed(() => route.name === 'workspace-meeting' ? Number(route.params.meetingId) : null)
const boardOpen = computed(() => meetingId.value !== null || route.query.view === 'canvas')
const chatOpen = computed(() => !boardOpen.value && route.query.view === 'chat')
const meetingsOpen = computed(() => !boardOpen.value && !chatOpen.value)
const room = computed(() => rooms.value.find(item => item.chatroomId === roomId.value))
const palettes = ['tile-sun', 'tile-sky', 'tile-mint', 'tile-pink']
const roomLocation = id => ({ name: 'workspace-chat', params: { id } })
const initials = name => /^[가-힣]/.test(name) ? name[0] : name.slice(0, 2).toUpperCase()

function expire() {
  auth.clear()
  void router.replace({ name: 'login', query: { redirect: route.fullPath } })
}

async function refreshRooms() {
  listError.value = ''
  try {
    rooms.value = await listRooms(auth.token)
    if ((!roomId.value || !room.value) && rooms.value.length) {
      await router.replace(roomLocation(rooms.value[0].chatroomId))
    } else if (roomId.value && !room.value) {
      await router.replace({ name: 'workspace-chat' })
    }
  } catch (error) {
    if (error.status === 401) expire()
    else listError.value = error.message
  } finally {
    loading.value = false
  }
}

async function refreshMembers() {
  const request = ++memberRequest
  const id = roomId.value
  if (!id) return
  memberError.value = ''
  try {
    const result = await listMembers(auth.token, id)
    if (request === memberRequest) members.value = result
  } catch (error) {
    if (request !== memberRequest) return
    if (error.status === 401) expire()
    else memberError.value = error.message
  }
}

watch(roomId, () => {
  members.value = []
  memberError.value = ''
  showMembers.value = false
  if (dialog.value?.open) dialog.value.close()
  void refreshMembers()
})

watch(meetingsOpen, open => {
  if (open && room.value) void refreshMembers()
})

onMounted(() => {
  void refreshRooms()
  if (roomId.value) void refreshMembers()
})

function refreshWorkspace() {
  void refreshRooms()
  void refreshMembers()
}

function onRoomEvent(event) {
  if (event.type === 'ROOM_DELETED' || (event.type === 'MEMBER_LEFT' && event.userId === auth.user.userId)) {
    void refreshRooms()
  } else if (event.chatroomId === roomId.value) {
    if (event.type === 'OWNER_CHANGED') void refreshRooms()
    void refreshMembers()
  }
}

async function openDialog(kind) {
  action.value = kind
  name.value = ''
  inviteLink.value = ''
  inviteExpiry.value = ''
  copied.value = false
  actionError.value = ''
  await nextTick()
  dialog.value.showModal()
}

async function create() {
  const title = name.value.trim()
  if (!title || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    const created = await createRoom(auth.token, title)
    rooms.value = [created, ...rooms.value]
    dialog.value.close()
    await router.push(roomLocation(created.chatroomId))
  } catch (error) {
    if (error.status === 401) expire()
    else actionError.value = error.message
  } finally {
    busy.value = false
  }
}

async function generateLink() {
  const id = roomId.value
  busy.value = true
  actionError.value = ''
  try {
    const invite = await issueInvite(auth.token, id)
    if (id !== roomId.value || action.value !== 'invite' || !dialog.value.open) return
    const href = router.resolve({ name: 'chat-invite', params: { token: invite.inviteToken } }).href
    inviteLink.value = new URL(href, location.origin).href
    inviteExpiry.value = new Date(invite.expiresAt).toLocaleString('ko-KR')
  } catch (error) {
    if (error.status === 401) expire()
    else actionError.value = error.message
  } finally {
    busy.value = false
  }
}

async function copyInvite() {
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    copied.value = true
    actionError.value = ''
  } catch {
    actionError.value = '링크를 선택해 직접 복사해 주세요.'
  }
}

async function logout() {
  await auth.logout()
  await router.replace({ name: 'login' })
}
</script>

<template>
  <div class="chat-app">
    <header class="chat-topbar">
      <RouterLink class="chat-brand" :to="{ name: 'workspace-chat' }">
        <img :src="logo" width="36" height="36" alt="">
        MeetingPeek
      </RouterLink>
      <div class="chat-profile" v-if="auth.user">
        <span class="chat-avatar avatar-you" aria-hidden="true">{{ auth.user.nickname.slice(-2) }}</span>
        <b>{{ auth.user.nickname }}</b>
        <RouterLink :to="{ name: 'friends' }" class="chat-quiet">친구</RouterLink>
        <button type="button" class="chat-quiet" :disabled="auth.busy" @click="logout">로그아웃</button>
      </div>
    </header>

    <div class="chat-layout">
      <nav class="workspace-rail" aria-label="워크스페이스 목록">
        <RouterLink v-for="(item, index) in rooms" :key="item.chatroomId" :to="roomLocation(item.chatroomId)"
          class="workspace-tile" :class="[palettes[index % palettes.length], { selected: roomId === item.chatroomId }]"
          :aria-label="item.name" :title="item.name">
          {{ initials(item.name) }}
        </RouterLink>
        <button type="button" class="workspace-tile tile-add" aria-label="워크스페이스 만들기"
          title="워크스페이스 만들기" @click="openDialog('create')"><ChatIcon name="plus" /></button>
      </nav>

      <main v-if="room && auth.user" class="workspace-chat">
        <div class="workspace-heading">
          <h1>{{ room.name }}</h1>
          <button type="button" class="chat-outline invite-button" @click="openDialog('invite')">
            <ChatIcon name="users" />멤버 초대
          </button>
        </div>
        <div class="workspace-tabs">
          <RouterLink :to="roomLocation(roomId)" class="workspace-tab"
            :class="{ 'tab-selected': meetingsOpen || meetingId !== null }" :aria-current="meetingsOpen ? 'page' : 'false'">
            <ChatIcon name="board" />회의 목록
          </RouterLink>
          <RouterLink :to="{ ...roomLocation(roomId), query: { view: 'chat' } }" class="workspace-tab"
            :class="{ 'tab-selected': chatOpen }" :aria-current="chatOpen ? 'page' : 'false'">
            <ChatIcon name="chat" />공용 채팅
          </RouterLink>
          <button v-if="!boardOpen" type="button" class="chat-quiet members-toggle" :aria-expanded="showMembers"
            aria-controls="workspace-members" @click="showMembers = !showMembers">멤버 {{ members.length }}</button>
        </div>

        <div class="workspace-chat-body" :class="{ 'workspace-board-open': boardOpen }">
          <MeetingList v-if="meetingsOpen" :key="roomId" :room-id="roomId" :token="auth.token" :user-id="auth.user.userId"
            :is-workspace-owner="(members.find(member => member.owner)?.userId ?? room.ownerId) === auth.user.userId"
            @expired="expire" @workspace-changed="refreshWorkspace" />
          <MeetingBoard v-else-if="meetingId !== null" :key="roomId + ':' + meetingId"
            :room-id="roomId" :meeting-id="meetingId" :token="auth.token" :user-id="auth.user.userId"
            @expired="expire" @workspace-changed="refreshWorkspace">
            <template #chat="{ meeting }">
              <ChatPanel title="회의 채팅" :room-id="roomId" :meeting-id="meeting.meetingId"
                :user="auth.user" :token="auth.token" :members="members"
                @expired="expire" @room-event="onRoomEvent"
                @room-unavailable="router.replace(roomLocation(roomId))" />
            </template>
          </MeetingBoard>
          <section v-else-if="boardOpen" class="workspace-canvas" aria-label="캔버스">
            <CanvasView :key="roomId" :workspace-id="roomId" :user-id="auth.user.userId" />
            <small class="workspace-canvas-note">이 브라우저에서만 편집할 수 있어요</small>
          </section>
          <ChatPanel v-if="chatOpen" :key="roomId" :room-id="roomId" :user="auth.user" :token="auth.token" :members="members"
            @expired="expire" @room-event="onRoomEvent" @room-unavailable="refreshRooms" />
          <aside v-if="!boardOpen" id="workspace-members" class="workspace-members" :class="{ 'members-open': showMembers }" aria-label="워크스페이스 멤버">
            <h2>멤버 <span>{{ members.length }}</span></h2>
            <p v-if="memberError" class="member-error" role="alert">{{ memberError }}</p>
            <button v-if="memberError" type="button" class="chat-outline" @click="refreshMembers">다시 불러오기</button>
            <ul>
              <li v-for="member in members" :key="member.userId">
                <span class="chat-avatar" :class="{ 'avatar-you': member.userId === auth.user.userId }" aria-hidden="true">
                  {{ member.nickname.slice(-2) }}
                </span>
                <b>{{ member.nickname }}</b>
                <span v-if="member.owner" class="owner-badge">방장</span>
                <small v-if="member.userId === auth.user.userId">나</small>
              </li>
            </ul>
          </aside>
        </div>
      </main>

      <main v-else class="workspace-empty">
        <p v-if="loading" role="status">워크스페이스를 불러오는 중…</p>
        <template v-else-if="listError">
          <p role="alert">{{ listError }}</p>
          <button type="button" class="chat-outline" @click="refreshRooms">다시 불러오기</button>
        </template>
        <template v-else>
          <div class="workspace-empty-icon"><ChatIcon name="chat" /></div>
          <h1>워크스페이스</h1>
          <p>워크스페이스를 만들고 팀원과 대화를 시작해 보세요.</p>
          <button type="button" class="chat-primary" @click="openDialog('create')"><ChatIcon name="plus" />워크스페이스 만들기</button>
        </template>
      </main>
    </div>

    <dialog ref="dialog" class="chat-dialog" aria-labelledby="chat-dialog-title" @cancel="busy && $event.preventDefault()">
      <template v-if="action === 'create'">
        <h2 id="chat-dialog-title">워크스페이스 만들기</h2>
        <form class="workspace-form" @submit.prevent="create">
          <label for="space-name">워크스페이스 이름</label>
          <input id="space-name" v-model="name" required maxlength="100" placeholder="예: 미팅피크" :readonly="busy" autofocus>
          <p v-if="actionError" class="dialog-error" role="alert">{{ actionError }}</p>
          <div class="dialog-actions">
            <button type="button" class="chat-outline" :disabled="busy" @click="dialog.close()">취소</button>
            <button class="chat-primary" :disabled="!name.trim() || busy">만들기</button>
          </div>
        </form>
      </template>
      <template v-else>
        <h2 id="chat-dialog-title">멤버 초대</h2>
        <p>초대 링크를 팀원에게 공유해 보세요.</p>
        <label v-if="inviteLink" class="invite-label">초대 링크
          <input :value="inviteLink" readonly @focus="$event.target.select()">
        </label>
        <small v-if="inviteExpiry">만료 {{ inviteExpiry }}</small>
        <p v-if="actionError" class="dialog-error" role="alert">{{ actionError }}</p>
        <div class="dialog-actions">
          <button type="button" class="chat-outline" :disabled="busy" @click="dialog.close()">닫기</button>
          <button v-if="inviteLink" type="button" class="chat-primary" @click="copyInvite">{{ copied ? '복사 완료' : '링크 복사' }}</button>
          <button v-else type="button" class="chat-primary" :disabled="busy" @click="generateLink">
            {{ busy ? '만드는 중…' : '초대 링크 만들기' }}
          </button>
        </div>
      </template>
    </dialog>
  </div>
</template>
