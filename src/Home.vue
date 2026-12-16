<template>
  <main>
    <img src="./logo.png" alt="" width="72" height="72">
    <h1>MeetingPeek</h1>
    <p>프론트엔드 개발 환경이 준비됐어요.</p>
    <p v-if="auth.user">{{ auth.user.nickname }}님으로 로그인했어요.</p>
    <button type="button" :disabled="auth.busy" @click="logout">로그아웃</button>
  </main>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { useAuthStore } from './auth/store.js'

const auth = useAuthStore()
const router = useRouter()
async function logout() {
  await auth.logout()
  router.replace({ name: 'login' })
}
</script>

<style scoped>
main {
  text-align: center;
  padding: 20vh 16px;
  color: #0a1831;
  font-family: system-ui, sans-serif;
}
img { border-radius: 18px }
</style>
