<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from '../friend/store.js'
import { useNotificationStore } from '../app/notifications.js'
import { inviteMessage, inviteState, useInviteStore } from './invites.js'
import { deleteRoom, issueInvite, leaveRoom, listMembers } from './api.js'
import { useRoomStore } from './rooms.js'
import { createRoomPresence, getPresence, presenceTopic, splitMembers } from './roomPresence.js'
import { listMeetings } from '../meeting/api.js'
import { messageFor } from '../friend/messages.js'
import TourCard from '../tour/TourCard.vue'
import ChatIcon from './ChatIcon.vue'
import ChatPanel from './ChatPanel.vue'
import AppShell from '../app/AppShell.vue'
import { nicknameInitials } from '../app/nickname.js'
import SlideName from '../app/SlideName.vue'
import { shortName } from '../app/slideName.js'
import MeetingList from '../meeting/MeetingList.vue'
import MeetingBoard from '../meeting/MeetingBoard.vue'
import AgentDialog from '../agent/AgentDialog.vue'
import AgentEntry from '../agent/AgentEntry.vue'
import { fullscreen } from '../canvas/fullscreen.js'
import './chat.css'

const CanvasView = defineAsyncComponent(() => import('../canvas/CanvasView.vue'))
const auth = useAuthStore()
const friend = useFriendStore()
const invites = useInviteStore()
const notification = useNotificationStore()
const route = useRoute()
const router = useRouter()
const roomStore = useRoomStore()
// 왼쪽 줄(AppShell)과 같은 목록을 씁니다.
const rooms = computed(() => roomStore.rooms)
const members = ref([])
const loading = ref(true)
const listError = ref('')
const memberError = ref('')
const showMembers = ref(false)
// 멤버 접속 상태와 지금 있는 회의 (back docs/workspace-presence.md). 방이 바뀌면 새로 만든다.
let presence = createRoomPresence()
const presenceRev = ref(0)
const presenceOf = userId => {
  void presenceRev.value
  return presence.of(userId)
}
// 프로토타입 memberList(): 방장을 맨 위에 두고 접속 중과 오프라인으로 나눈다.
const memberGroups = computed(() => splitMembers(members.value, presenceOf))
// "'회의명' 회의 중" 버튼에 쓸 회의 이름
const meetings = ref([])
const meetingTitle = id => meetings.value.find(m => m.meetingId === id)?.title ?? null
const requestingId = ref(null) // 지금 친구 요청을 보내는 멤버
const dialog = ref(null)
const action = ref('')
const successorId = ref(null)
const inviteLink = ref('')
const inviteExpiry = ref('')
const copied = ref(false)
const actionError = ref('')
const busy = ref(false)
const invitingId = ref(null) // 지금 초대를 보내는 친구의 userId
const friendsError = ref('')
let memberRequest = 0

const roomId = computed(() => Number(route.params.id))
const meetingId = computed(() => route.name === 'workspace-meeting' ? Number(route.params.meetingId) : null)
const meetingChat = ref(null)
const agentDialog = ref(null)
function shareMeetingText(text) {
  if (!meetingChat.value) throw new Error('회의 채팅에 연결된 뒤 다시 시도해 주세요.')
  return meetingChat.value.shareText(text)
}
const boardOpen = computed(() => meetingId.value !== null || route.query.view === 'canvas')
const chatOpen = computed(() => !boardOpen.value && route.query.view === 'chat')
const meetingsOpen = computed(() => !boardOpen.value && !chatOpen.value)
const room = computed(() => rooms.value.find(item => item.chatroomId === roomId.value))
const isOwner = computed(() =>
  (members.value.find(member => member.owner)?.userId ?? room.value?.ownerId) === auth.user?.userId)
const canDelete = computed(() => !memberError.value && members.value.length === 1
  && members.value[0].owner && members.value[0].userId === auth.user?.userId)
const successors = computed(() => members.value.filter(member => member.userId !== auth.user?.userId))
const canLeave = computed(() => !isOwner.value || (!memberError.value
  && successors.value.some(member => member.userId === successorId.value)))
const roomLocation = id => ({ name: 'workspace-chat', params: { id } })
// 멤버 초대 창의 친구 목록. 이미 멤버인 친구와 초대를 보내 둔 친구는 버튼을 막습니다.
const inviteFriends = computed(() => {
  const memberIds = new Set(members.value.map(member => member.userId))
  return friend.friends.map(item => ({
    ...item,
    state: inviteState(item, { roomId: roomId.value, memberIds, isPending: invites.isPending }),
  }))
})
const inviteButtonText = item => ({ member: '참여 중', pending: '초대 대기 중' })[item.state]
  ?? (invitingId.value === item.userId ? '보내는 중…' : '초대')

function expire() {
  auth.clear()
  roomStore.reset()
  void router.replace({ name: 'login', query: { redirect: route.fullPath } })
}

async function refreshRooms() {
  listError.value = ''
  try {
    await roomStore.load()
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

async function loadPresence(id) {
  const current = presence
  current.begin()
  try {
    const list = await getPresence(auth.token, id)
    if (current !== presence) return
    current.load(list)
    presenceRev.value++
  } catch (error) {
    if (error.status === 401) expire()
  }
}

async function loadMeetings(id) {
  try {
    const list = await listMeetings(auth.token, id)
    if (id === roomId.value) meetings.value = list
  } catch {
    // 회의 이름을 못 불러오면 "회의 중"만 보인다
  }
}

// 다른 멤버가 방금 만든 회의에 들어가면 이름을 모르니 회의 목록을 다시 불러온다.
watch(() => members.value.map(m => presenceOf(m.userId).meetingId), ids => {
  if (ids.some(id => id != null && !meetingTitle(id))) void loadMeetings(roomId.value)
})

let stopPresence = null
watch([roomId, () => auth.user?.userId], ([id, me]) => {
  stopPresence?.()
  stopPresence = null
  presence = createRoomPresence({ me })
  presenceRev.value++
  meetings.value = []
  if (!id || me == null) return
  stopPresence = notification.watchTopic(
    presenceTopic(id),
    event => {
      if (presence.handle(event, id)) presenceRev.value++
    },
    () => loadPresence(id),
  )
  void loadMeetings(id)
}, { immediate: true })
onBeforeUnmount(() => stopPresence?.())

function openMeetingOf(member) {
  const id = presenceOf(member.userId).meetingId
  if (id != null) void router.push({ name: 'workspace-meeting', params: { id: roomId.value, meetingId: id } })
}

async function befriend(member) {
  requestingId.value = member.userId
  try {
    await friend.sendTo(member.userId)
    notification.showToast(`${shortName(member.nickname)}님에게 친구 요청을 보냈어요`)
  } catch (error) {
    if (error.status === 401) return expire()
    notification.showToast(messageFor(error))
  } finally {
    requestingId.value = null
  }
}

watch(roomId, () => {
  members.value = []
  memberError.value = ''
  showMembers.value = false
  if (dialog.value?.open) dialog.value.close()
  void refreshMembers()
})

// 내 프로필에서 닉네임을 바꾸면 멤버 목록의 내 이름도 바로 맞춥니다.
watch(() => auth.user?.nickname, name => {
  if (name && room.value) void refreshMembers()
})

watch(meetingsOpen, open => {
  if (open && room.value) void refreshMembers()
})

onMounted(() => {
  void refreshRooms()
  if (roomId.value) void refreshMembers()
  if (!friend.loaded) friend.load().catch(() => {})
  if (!invites.loaded) invites.load().catch(() => {})
})

// 채팅 창이 닫혀 있어도 로그인 공통 알림 연결로 방 알림(새 멤버 입장 등)을 받습니다.
const stopRoomEvents = notification.onRoom(event => onRoomEvent(event))
onBeforeUnmount(stopRoomEvents)

function refreshWorkspace() {
  void refreshRooms()
  void refreshMembers()
}

function onRoomEvent(event) {
  const mine = event.userId === auth.user?.userId
  if (['INVITE_RECEIVED', 'INVITE_REJECTED'].includes(event.type)) return
  if (event.type === 'ROOM_DELETED' || (['MEMBER_LEFT', 'MEMBER_JOINED'].includes(event.type) && mine)) {
    // 다른 탭이나 친구 화면에서 초대를 수락해 들어간 방도 왼쪽 목록에 바로 보이게 합니다.
    void refreshRooms()
  } else if (event.chatroomId === roomId.value) {
    if (event.type === 'OWNER_CHANGED') void refreshRooms()
    void refreshMembers()
    // 멤버가 들어오거나 나가면 접속 상태 목록도 다시 맞춘다(문서 권장).
    if (['MEMBER_JOINED', 'MEMBER_LEFT'].includes(event.type)) void loadPresence(roomId.value)
  }
}

async function openDialog(kind) {
  if (busy.value) return
  action.value = kind
  successorId.value = null
  inviteLink.value = ''
  inviteExpiry.value = ''
  copied.value = false
  actionError.value = ''
  friendsError.value = ''
  if (kind === 'invite') {
    // 창을 열 때 친구와 멤버를 다시 불러와, 그 사이 바뀐 상태로 버튼을 그립니다.
    friend.load().catch(error => {
      if (error.status === 401) expire()
      else friendsError.value = inviteMessage(error)
    })
    void refreshMembers()
    // 다른 멤버가 보낸 초대까지 대기 중으로 보이게 서버 목록으로 맞춥니다.
    // 이 API가 없는 서버(404)에서는 이 탭에서 보낸 초대만으로 표시합니다.
    invites.loadPending(roomId.value).catch(error => {
      if (error.status === 401) expire()
    })
  } else {
    void refreshMembers()
  }
  await nextTick()
  dialog.value.showModal()
}

// 멤버 초대 창에서 AI 에이전트 창으로 넘어간다. 한 번에 창 하나만 띄운다.
function openAgents() {
  dialog.value.close()
  agentDialog.value?.open()
}

async function confirmRoomAction() {
  const deleting = action.value === 'delete'
  if (busy.value || (deleting ? !canDelete.value : !canLeave.value)) return
  const id = roomId.value
  const token = auth.token
  busy.value = true
  actionError.value = ''
  try {
    if (deleting) await deleteRoom(token, id)
    else await leaveRoom(token, id, isOwner.value ? successorId.value : null)
    if (token !== auth.token) return
    roomStore.remove(id)
    if (id === roomId.value) dialog.value?.close()
    notification.showToast(deleting ? '워크스페이스를 삭제했어요' : '워크스페이스에서 나왔어요')
    await refreshRooms()
  } catch (error) {
    if (token !== auth.token) return
    if (error.status === 401) return expire()
    if (id !== roomId.value) return
    actionError.value = error.message
    if (error.status === 404) void refreshRooms()
    if ([400, 403, 409].includes(error.status)) refreshWorkspace()
  } finally {
    busy.value = false
  }
}

async function inviteFriend(item) {
  const id = roomId.value
  invitingId.value = item.userId
  actionError.value = ''
  try {
    await invites.invite(id, item.userId)
  } catch (error) {
    if (error.status === 401) return expire()
    if (error.code === 'CHATROOM_ALREADY_MEMBER') void refreshMembers()
    // 대기 중이라는 응답은 버튼이 이미 '초대 대기 중'으로 바뀌어서 따로 알리지 않습니다.
    if (error.code !== 'INVITE_PENDING' && id === roomId.value) actionError.value = inviteMessage(error)
  } finally {
    invitingId.value = null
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
</script>

<template>
  <!-- 헤더, 왼쪽 줄, 워크스페이스 만들기 창, 알림은 공통 틀(AppShell)이 맡습니다. -->
  <AppShell v-slot="{ openCreateWorkspace }">
    <div class="chat-app workspace-view">
      <section v-if="room && auth.user" class="workspace-chat" :class="{ 'workspace-meeting': meetingId !== null }">
        <!-- 회의에 들어가면 화면 전체가 회의가 된다(프로토타입 board()). 워크스페이스 제목과 탭은 회의 목록·공용 채팅에서만. -->
        <div v-if="meetingId === null" class="workspace-heading">
          <h1>{{ room.name }}</h1>
          <div class="workspace-actions">
            <button v-if="canDelete" type="button" class="chat-outline" @click="openDialog('delete')">
              팀 삭제
            </button>
            <button v-else-if="members.length > 1" type="button" class="chat-outline" @click="openDialog('leave')">
              팀 나가기
            </button>
            <button type="button" class="chat-outline" @click="openDialog('invite')">
              <ChatIcon name="users" />멤버 초대
            </button>
          </div>
        </div>
        <div v-if="meetingId === null" class="workspace-tabs">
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

        <div class="workspace-chat-body" :class="{ 'workspace-board-open': boardOpen, 'canvas-fullscreen': fullscreen && meetingId !== null }"
          :data-fullscreen-root="meetingId !== null ? '' : null">
          <MeetingList v-if="meetingsOpen" :key="roomId" :room-id="roomId" :token="auth.token" :user-id="auth.user.userId"
            :is-workspace-owner="isOwner"
            @expired="expire" @workspace-changed="refreshWorkspace" />
          <MeetingBoard v-else-if="meetingId !== null" :key="roomId + ':' + meetingId"
            :room-id="roomId" :room-name="room.name" :meeting-id="meetingId" :token="auth.token" :user-id="auth.user.userId" :members="members"
            :share-text="shareMeetingText"
            @expired="expire" @workspace-changed="refreshWorkspace" @invite="openDialog('invite')">
            <template #chat="{ meeting, stowed }">
              <ChatPanel ref="meetingChat" title="회의 채팅" :room-id="roomId" :meeting-id="meeting.meetingId"
                :user="auth.user" :token="auth.token" :members="members" :stowed="stowed"
                @expired="expire" @room-event="onRoomEvent"
                @room-unavailable="router.replace(roomLocation(roomId))" />
            </template>
          </MeetingBoard>
          <section v-else-if="boardOpen" class="workspace-canvas" aria-label="캔버스">
            <CanvasView :key="roomId" :workspace-id="roomId" :user-id="auth.user.userId" />
            <small class="workspace-canvas-note">이 브라우저에서만 편집할 수 있어요</small>
          </section>
          <ChatPanel v-if="chatOpen" :key="roomId" :room-id="roomId" :user="auth.user" :token="auth.token" :members="members" workspace-chat
            @expired="expire" @room-event="onRoomEvent" @room-unavailable="refreshRooms" />
          <aside v-if="!boardOpen" id="workspace-members" class="workspace-members" :class="{ 'members-open': showMembers }" aria-label="워크스페이스 멤버">
            <p v-if="memberError" class="member-error" role="alert">{{ memberError }}</p>
            <button v-if="memberError" type="button" class="chat-outline" @click="refreshMembers">다시 불러오기</button>
            <!-- 프로토타입 memberList(): 접속 중 / 오프라인, 방장 왕관, 있는 회의, 친구 요청 -->
            <template v-for="group in [['접속 중', memberGroups.online], ['오프라인', memberGroups.offline]]" :key="group[0]">
              <template v-if="group[0] === '접속 중' || group[1].length">
                <h2 :class="{ offline: group[0] === '오프라인' }">{{ group[0] }} <span>{{ group[1].length }}</span></h2>
                <ul>
                  <li v-for="member in group[1]" :key="member.userId" data-slide-host :class="{ away: !presenceOf(member.userId).online }">
                    <span class="chat-avatar" :class="[{ 'avatar-you': member.userId === auth.user.userId }, presenceOf(member.userId).online ? 'on' : 'off']" aria-hidden="true">
                      {{ nicknameInitials(member.nickname) }}
                    </span>
                    <span class="member-main">
                      <span class="member-name">
                        <SlideName tag="b">{{ member.nickname }}</SlideName>
                        <span v-if="member.owner" class="crown" title="방장" aria-label="방장">
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" /></svg>
                        </span>
                      </span>
                      <button v-if="presenceOf(member.userId).meetingId != null" type="button" class="member-where"
                        :title="(meetingTitle(presenceOf(member.userId).meetingId) ?? '회의') + '로 이동'" @click="openMeetingOf(member)">
                        {{ meetingTitle(presenceOf(member.userId).meetingId) ? `'${meetingTitle(presenceOf(member.userId).meetingId)}' 회의 중` : '회의 중' }}
                      </button>
                    </span>
                    <small v-if="friend.relationOf(member.userId) === 'me'">나</small>
                    <small v-else-if="friend.relationOf(member.userId) === 'sent'" class="member-state">요청 보냄</small>
                    <small v-else-if="friend.relationOf(member.userId) === 'received'" class="member-state">요청 받음</small>
                    <button v-else-if="friend.relationOf(member.userId) === 'none' && friend.loaded" type="button" class="chat-outline member-befriend"
                      :disabled="requestingId === member.userId" :aria-label="member.nickname + '에게 친구 요청'" @click="befriend(member)">
                      <ChatIcon name="plus" />친구 요청
                    </button>
                  </li>
                </ul>
              </template>
            </template>
          </aside>
        </div>
      </section>

      <section v-else class="workspace-empty">
        <p v-if="loading" role="status">워크스페이스를 불러오는 중…</p>
        <template v-else-if="listError">
          <p role="alert">{{ listError }}</p>
          <button type="button" class="chat-outline" @click="refreshRooms">다시 불러오기</button>
        </template>
        <template v-else>
          <div class="workspace-empty-icon"><ChatIcon name="chat" /></div>
          <h1>워크스페이스</h1>
          <p>워크스페이스를 만들고 팀원과 대화를 시작해 보세요.</p>
          <button type="button" class="chat-primary" @click="openCreateWorkspace"><ChatIcon name="plus" />워크스페이스 만들기</button>
          <TourCard />
        </template>
      </section>

      <dialog ref="dialog" class="chat-dialog" aria-labelledby="chat-dialog-title" @cancel="busy && $event.preventDefault()">
        <template v-if="action === 'invite'">
          <h2 id="chat-dialog-title">멤버 초대</h2>
          <section class="dialog-people invite-friends" aria-labelledby="invite-friends-title">
            <h3 id="invite-friends-title">친구 목록에서 바로 초대</h3>
            <p v-if="friendsError" class="dialog-error" role="alert">{{ friendsError }}</p>
            <p v-else-if="!friend.loaded" class="invite-friends-note" role="status">친구 목록을 불러오는 중…</p>
            <p v-else-if="!inviteFriends.length" class="invite-friends-note">
              아직 친구가 없어요. <RouterLink :to="{ name: 'friends' }">친구 화면</RouterLink>에서 먼저 친구를 추가해 보세요.
            </p>
            <ul v-else>
              <li v-for="item in inviteFriends" :key="item.userId" data-slide-host>
                <span class="chat-avatar" aria-hidden="true">{{ nicknameInitials(item.nickname) }}</span>
                <span class="dialog-person-name"><SlideName tag="b">{{ item.nickname }}</SlideName><small>@{{ item.loginId }}</small></span>
                <button type="button" :class="item.state === 'available' ? 'chat-outline' : 'chat-quiet invite-friend-state'"
                  :disabled="item.state !== 'available' || invitingId !== null"
                  :aria-label="`${item.nickname} ${inviteButtonText(item)}`" @click="inviteFriend(item)">
                  {{ inviteButtonText(item) }}
                </button>
              </li>
            </ul>
          </section>
          <p class="invite-link-note">또는 초대 링크를 만들어 팀원에게 공유해 보세요.</p>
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
          <!-- AI 에이전트는 회의에 부르는 것이라 회의 안에서만 보인다. -->
          <AgentEntry v-if="meetingId !== null" :key="meetingId" :meeting-id="meetingId" @open="openAgents" />
        </template>
        <template v-else-if="action === 'leave' || action === 'delete'">
          <h2 id="chat-dialog-title">{{ action === 'delete' ? '정말 팀을 삭제할까요?' : '정말 팀에서 나갈까요?' }}</h2>
          <p v-if="action === 'delete'">‘{{ room?.name }}’의 공용 채팅과 회의 기록이 모두 삭제됩니다.</p>
          <p v-else-if="canDelete">팀에 혼자 남았어요. 팀을 삭제하면 워크스페이스 목록에서 사라집니다.</p>
          <template v-else>
            <p>‘{{ room?.name }}’ 워크스페이스에서 나갑니다.</p>
            <section v-if="isOwner && successors.length" class="dialog-people successor-list" aria-labelledby="successor-title">
              <h3 id="successor-title">방장을 위임할 팀원</h3>
              <ul>
                <li v-for="member in successors" :key="member.userId" data-slide-host>
                  <span class="chat-avatar" aria-hidden="true">{{ nicknameInitials(member.nickname) }}</span>
                  <span class="dialog-person-name"><SlideName tag="b">{{ member.nickname }}</SlideName></span>
                  <button type="button" :class="successorId === member.userId ? 'chat-primary' : 'chat-outline'"
                    :disabled="busy || !!memberError" :aria-pressed="successorId === member.userId"
                    :aria-label="`${member.nickname} 선택`" @click="successorId = member.userId">
                    선택
                  </button>
                </li>
              </ul>
            </section>
            <p v-else-if="isOwner && !memberError" role="status">팀원을 불러오는 중…</p>
          </template>
          <p v-if="actionError || memberError" class="dialog-error" role="alert">{{ actionError || memberError }}</p>
          <div class="dialog-actions">
            <button type="button" class="chat-outline" :disabled="busy" @click="dialog.close()">취소</button>
            <button v-if="action === 'delete'" type="button" class="danger-button" :disabled="busy || !canDelete"
              @click="confirmRoomAction">팀 삭제</button>
            <button v-else-if="canDelete" type="button" class="chat-outline" :disabled="busy"
              @click="action = 'delete'; actionError = ''">팀 삭제로 이동</button>
            <button v-else type="button" class="danger-button" :disabled="busy || !canLeave"
              @click="confirmRoomAction">{{ isOwner ? '위임하고 나가기' : '나가기' }}</button>
          </div>
        </template>
      </dialog>
      <AgentDialog v-if="meetingId !== null && auth.user" :key="meetingId" ref="agentDialog" :meeting-id="meetingId"
        :meeting-title="meetingTitle(meetingId) ?? ''" :user-id="auth.user.userId" :is-workspace-owner="isOwner"
        @members="openDialog('invite')" @expired="expire" />
    </div>
  </AppShell>
</template>
