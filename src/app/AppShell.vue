<script setup>
// 로그인한 뒤 화면의 공통 틀: 위 헤더, 왼쪽 워크스페이스 줄, 가운데 내용.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from '../friend/store.js'
import { useInviteStore } from '../chat/invites.js'
import { listRooms } from '../chat/api.js'
import { useNotificationStore } from './notifications.js'
import UserAvatar from './UserAvatar.vue'
import ChatRail from './ChatRail.vue'
import logo from '../logo.png'
import './app.css'

const auth = useAuthStore()
const friend = useFriendStore()
const invites = useInviteStore()
const notification = useNotificationStore()
const router = useRouter()
const profile = ref(null)
const rooms = ref([])
// 탈퇴는 프로필 창 안에서 한 번 더 확인합니다. 창을 닫으면 처음 상태로 돌아갑니다.
const confirming = ref(false)
const withdrawError = ref('')

// 헤더 배지를 위해 처음 한 번 불러옵니다. 실시간 연결이 붙으면 그쪽에서도 다시 불러옵니다.
// 실패해도 배지만 안 보일 뿐이라 조용히 넘깁니다.
onMounted(() => {
  if (!friend.loaded) friend.load().catch(() => {})
  if (!invites.loaded) invites.load().catch(() => {})
  void refreshRooms()
})

async function refreshRooms() {
  try {
    rooms.value = await listRooms(auth.token)
  } catch {
    // 워크스페이스 화면에서 목록을 다시 불러올 수 있습니다.
  }
}

onBeforeUnmount(notification.onRoom(event => {
  if (event.type === 'ROOM_DELETED' ||
      (['MEMBER_JOINED', 'MEMBER_LEFT'].includes(event.type) && event.userId === auth.user?.userId)) {
    void refreshRooms()
  }
}))

async function logout() {
  profile.value.close()
  await auth.logout()
  friend.reset()
  router.replace({ name: 'login' })
}

function resetWithdraw() {
  confirming.value = false
  withdrawError.value = ''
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
  router.replace({ name: 'login' })
}

const friendLabel = () => (notification.badgeCount ? `친구, 받은 요청 ${notification.badgeCount}개` : '친구')
</script>

<template>
  <div class="app">
    <header>
      <strong><img :src="logo" alt="">MeetingPeek</strong>
      <span class="grow" />
      <!-- 워크스페이스 화면(채팅)은 아직 자기 틀을 따로 씁니다. 두 틀을 합칠 때까지 링크로 오갑니다. -->
      <RouterLink :to="{ name: 'workspace-chat' }" class="friendLink" aria-label="워크스페이스" title="워크스페이스">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z" />
        </svg>
        워크스페이스
      </RouterLink>
      <RouterLink to="/" class="friendLink" :aria-label="friendLabel()" :title="friendLabel()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.6 3.6 0 1 1-7.2 0A3.6 3.6 0 1 1 12 7 M16 4q6 3 0 6 M18 14q4 1 4 6" />
        </svg>
        친구<span v-if="notification.badgeCount" class="badge">{{ notification.badgeCount }}</span>
      </RouterLink>
      <button type="button" class="profile" aria-label="내 프로필" title="내 프로필" @click="profile.showModal()">
        <UserAvatar :name="auth.user.nickname" me />{{ auth.user.nickname }}
      </button>
    </header>
    <main>
      <ChatRail :rooms="rooms" />
      <slot />
    </main>

    <dialog ref="profile" aria-labelledby="profile-title" @close="resetWithdraw">
      <div class="row">
        <h3 id="profile-title">{{ auth.user.nickname }} <small>@{{ auth.user.loginId }}</small></h3>
        <button type="button" aria-label="닫기" title="닫기" @click="profile.close()">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>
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
          <button type="button" class="danger" :disabled="auth.busy" @click="withdraw">탈퇴하기</button>
        </div>
      </section>
    </dialog>
    <div v-if="notification.toast" :key="notification.toast.key" class="toast" role="status">{{ notification.toast.text }}</div>
  </div>
</template>
