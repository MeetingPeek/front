<script setup>
// 로그인한 뒤 화면의 공통 틀: 위 헤더, 왼쪽 워크스페이스 줄, 가운데 내용.
// 친구, 1:1 채팅, 워크스페이스(회의 포함) 화면이 모두 이 틀을 씁니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from '../friend/store.js'
import { useInviteStore } from '../chat/invites.js'
import { useRoomStore } from '../chat/rooms.js'
import { createRoom } from '../chat/api.js'
import { useNotificationStore } from './notifications.js'
import UserAvatar from './UserAvatar.vue'
import ProfileEdit from './ProfileEdit.vue'
import ChatRail from './ChatRail.vue'
import SlideName from './SlideName.vue'
import ChatIcon from '../chat/ChatIcon.vue'
import ProofreadControl from '../ai/ProofreadControl.vue'
import logo from '../logo.png'
import './app.css'
import '../chat/chat.css'

const auth = useAuthStore()
const friend = useFriendStore()
const invites = useInviteStore()
const roomStore = useRoomStore()
const notification = useNotificationStore()
const route = useRoute()
const router = useRouter()
const profile = ref(null)
// 탈퇴는 프로필 창 안에서 한 번 더 확인합니다. 창을 닫으면 처음 상태로 돌아갑니다.
const confirming = ref(false)
const withdrawError = ref('')
const editing = ref('') // 프로필 창에 띄운 변경 폼: '' | 'nickname' | 'password'

// 워크스페이스 만들기 창. 어느 화면에서든 왼쪽 줄의 + 버튼으로 엽니다.
const createDialog = ref(null)
const roomName = ref('')
const creating = ref(false)
const createError = ref('')

const inWorkspace = computed(() => String(route.name ?? '').startsWith('workspace-'))
const selectedRoomId = computed(() => (inWorkspace.value && route.params.id ? Number(route.params.id) : null))

async function seeWorkspaceActivity(roomId) {
  if (!roomId || document.visibilityState !== 'visible') return
  if (!roomStore.loaded) await roomStore.load().catch(() => {})
  if (selectedRoomId.value === roomId) await roomStore.markActivitySeen(roomId).catch(() => {})
}

watch(selectedRoomId, seeWorkspaceActivity, { immediate: true })

// 헤더 배지와 왼쪽 줄을 위해 처음 한 번 불러옵니다. 실시간 연결이 붙으면 그쪽에서도 다시 불러옵니다.
// 실패해도 배지만 안 보일 뿐이라 조용히 넘깁니다. 워크스페이스 화면은 목록을 직접 다시 불러와 오류를 보여 줍니다.
onMounted(() => {
  if (!friend.loaded) friend.load().catch(() => {})
  if (!invites.loaded) invites.load().catch(() => {})
  if (!roomStore.loaded) roomStore.load().catch(() => {})
})

onBeforeUnmount(notification.onRoom(event => {
  if (event.type === 'ROOM_DELETED' ||
      (['MEMBER_JOINED', 'MEMBER_LEFT'].includes(event.type) && event.userId === auth.user?.userId)) {
    roomStore.load().catch(() => {})
  }
}))

function expire() {
  auth.clear()
  friend.reset()
  roomStore.reset()
  void router.replace({ name: 'login', query: { redirect: route.fullPath } })
}

async function openCreateWorkspace() {
  roomName.value = ''
  createError.value = ''
  await nextTick()
  createDialog.value.showModal()
}

async function createWorkspace() {
  const title = roomName.value.trim()
  if (!title || creating.value) return
  creating.value = true
  createError.value = ''
  try {
    const created = await createRoom(auth.token, title)
    roomStore.add(created)
    createDialog.value.close()
    await router.push({ name: 'workspace-chat', params: { id: created.chatroomId } })
  } catch (error) {
    if (error.status === 401) {
      createDialog.value.close()
      expire()
    } else {
      createError.value = error.message
    }
  } finally {
    creating.value = false
  }
}

async function logout() {
  profile.value.close()
  await auth.logout()
  friend.reset()
  roomStore.reset()
  router.replace({ name: 'login' })
}

function resetWithdraw() {
  confirming.value = false
  withdrawError.value = ''
}

function resetProfile() {
  editing.value = ''
  resetWithdraw()
}

function edit(kind) {
  resetWithdraw()
  editing.value = kind
}

// 폼을 취소하면 그 폼을 연 버튼으로 포커스를 돌려줍니다.
async function cancelEdit() {
  const kind = editing.value
  editing.value = ''
  await nextTick()
  profile.value?.querySelector(`[data-edit=${kind}]`)?.focus()
}

// 알림 토스트는 창 뒤에 가려지므로 창을 닫고 띄웁니다.
function profileSaved(text) {
  profile.value.close()
  notification.showToast(text)
}

function profileExpired() {
  profile.value.close()
  expire()
}

async function withdraw() {
  withdrawError.value = ''
  try {
    await auth.withdraw()
  } catch (e) {
    if (e.status === 401) {
      auth.clear()
    } else {
      withdrawError.value = e.code === 'NETWORK_ERROR' ? '서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.' : e.message
      return
    }
  }
  profile.value.close()
  friend.reset()
  roomStore.reset()
  router.replace({ name: 'login' })
}

const friendLabel = () => (notification.badgeCount ? `친구, 받은 요청 ${notification.badgeCount}개` : '친구')
</script>

<template>
  <!-- 토큰이 끝나 로그인 화면으로 넘어가는 사이(auth.user가 비는 순간)에는 그리지 않는다 -->
  <div v-if="auth.user" class="app">
    <header>
      <RouterLink to="/" class="brand"><img :src="logo" alt="">MeetingPeek</RouterLink>
      <span class="grow" />
      <RouterLink :to="{ name: 'workspace-chat' }" class="friendLink" :class="{ current: inWorkspace }"
        :aria-current="inWorkspace ? 'page' : undefined" aria-label="워크스페이스" title="워크스페이스">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z" />
        </svg>
        워크스페이스
      </RouterLink>
      <RouterLink to="/" class="friendLink" :class="{ current: route.name === 'friends' }" :aria-label="friendLabel()" :title="friendLabel()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.6 3.6 0 1 1-7.2 0A3.6 3.6 0 1 1 12 7 M16 4q6 3 0 6 M18 14q4 1 4 6" />
        </svg>
        친구<span v-if="notification.badgeCount" class="badge">{{ notification.badgeCount }}</span>
      </RouterLink>
      <button type="button" class="profile" aria-label="내 프로필" title="내 프로필" data-slide-host @click="profile.showModal()">
        <UserAvatar :name="auth.displayName" me /><SlideName class="profile-name">{{ auth.displayName }}</SlideName>
      </button>
    </header>
    <main :class="{ 'in-meeting': route.name === 'workspace-meeting' }">
      <ChatRail :rooms="roomStore.rooms" :selected-room-id="selectedRoomId" @workspace-open="seeWorkspaceActivity">
        <template #workspaceAction="{ expanded }">
          <button type="button" class="rail-item rail-action" data-slide-host aria-label="워크스페이스 만들기"
            :title="expanded ? undefined : '워크스페이스 만들기'" @click="openCreateWorkspace">
            <span class="workspace-tile tile-add"><ChatIcon name="plus" /></span>
            <SlideName v-if="expanded" class="rail-name">워크스페이스 만들기</SlideName>
          </button>
        </template>
      </ChatRail>
      <slot :open-create-workspace="openCreateWorkspace" />
    </main>

    <dialog ref="profile" class="app-dialog" aria-labelledby="profile-title" @close="resetProfile"
      @cancel="editing && auth.busy && $event.preventDefault()">
      <div class="row" data-slide-host>
        <h3 id="profile-title"><SlideName>{{ auth.displayName }}</SlideName> <small>@{{ auth.user.loginId }}</small></h3>
        <button type="button" aria-label="닫기" title="닫기" :disabled="!!editing && auth.busy" @click="profile.close()">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>
      <ProfileEdit v-if="editing" :key="editing" :kind="editing" @cancel="cancelEdit" @saved="profileSaved" @expired="profileExpired" />
      <template v-else>
        <div class="profile-actions">
          <button type="button" class="outline" data-edit="nickname" :disabled="auth.busy" @click="edit('nickname')">닉네임 변경</button>
          <button v-if="auth.hasPassword" type="button" class="outline" data-edit="password" :disabled="auth.busy" @click="edit('password')">비밀번호 변경</button>
        </div>
        <RouterLink :to="{ name: 'tour' }" class="outline tour-link">체험 모아보기</RouterLink>
        <button type="button" class="outline" :disabled="auth.busy" @click="logout">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H4v16h6M9 12h13M17 7l5 5-5 5" /></svg>
          로그아웃
        </button>
        <button v-if="!confirming" type="button" class="withdraw-link" @click="confirming = true">회원 탈퇴</button>
        <section v-else class="withdraw" aria-label="회원 탈퇴 확인">
          <p><b>정말 탈퇴할까요?</b> 계정 정보가 지워지고 되돌릴 수 없어요. 남긴 채팅과 캔버스 기록은 "탈퇴한 사용자"로 남아요.</p>
          <p v-if="withdrawError" class="withdraw-error" role="alert">{{ withdrawError }}</p>
          <div class="row">
            <button type="button" class="outline" :disabled="auth.busy" @click="resetWithdraw">취소</button>
            <button type="button" class="danger-button" :disabled="auth.busy" @click="withdraw">탈퇴하기</button>
          </div>
        </section>
      </template>
    </dialog>

    <dialog ref="createDialog" class="chat-dialog chat-app" aria-labelledby="create-workspace-title"
      @cancel="creating && $event.preventDefault()">
      <h2 id="create-workspace-title">워크스페이스 만들기</h2>
      <form class="workspace-form" @submit.prevent="createWorkspace">
        <label for="space-name">워크스페이스 이름</label>
        <div class="proofread-field">
          <input id="space-name" v-model="roomName" required maxlength="100" placeholder="예: 미팅피크" :readonly="creating" autofocus>
          <ProofreadControl v-model="roomName" :token="auth.token" :max-length="100" :blocked="creating" />
        </div>
        <p v-if="createError" class="dialog-error" role="alert">{{ createError }}</p>
        <div class="dialog-actions">
          <button type="button" class="chat-outline" :disabled="creating" @click="createDialog.close()">취소</button>
          <button class="chat-primary" :disabled="!roomName.trim() || creating">만들기</button>
        </div>
      </form>
    </dialog>

    <div v-if="notification.toast" :key="notification.toast.key" class="toast" role="status">{{ notification.toast.text }}</div>
  </div>
</template>
