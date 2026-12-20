<script setup>
// 로그인한 뒤 화면의 공통 틀: 위 헤더, 왼쪽 워크스페이스 줄, 가운데 내용.
// 왼쪽 워크스페이스 목록은 워크스페이스 기능(현준 담당)이 붙을 때 채웁니다.
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from '../friend/store.js'
import UserAvatar from './UserAvatar.vue'
import logo from '../logo.png'
import './app.css'

const auth = useAuthStore()
const friend = useFriendStore()
const router = useRouter()
const profile = ref(null)

// 헤더의 받은 요청 개수 배지를 위해 처음 한 번 불러옵니다. 실패해도 배지만 안 보일 뿐이라 조용히 넘깁니다.
onMounted(() => {
  if (!friend.loaded) friend.load().catch(() => {})
})

async function logout() {
  profile.value.close()
  await auth.logout()
  friend.reset()
  router.replace({ name: 'login' })
}

const friendLabel = () => (friend.requestCount ? `친구, 받은 요청 ${friend.requestCount}개` : '친구')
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
        친구<span v-if="friend.requestCount" class="badge">{{ friend.requestCount }}</span>
      </RouterLink>
      <button type="button" class="profile" aria-label="내 프로필" title="내 프로필" @click="profile.showModal()">
        <UserAvatar :name="auth.user.nickname" me />{{ auth.user.nickname }}
      </button>
    </header>
    <main>
      <nav aria-label="워크스페이스" />
      <slot />
    </main>

    <dialog ref="profile" aria-labelledby="profile-title">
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
    </dialog>
  </div>
</template>
