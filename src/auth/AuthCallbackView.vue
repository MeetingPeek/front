<script setup>
// 기존 회원이 구글 인증을 마치면 back이 이 주소로 보냅니다.
// 콜백 세션(60초)으로 토큰을 한 번 받아 오고, 실패하면 로그인 화면에 오류를 보여 줍니다.
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import './auth.css'

const auth = useAuthStore()
const router = useRouter()

onMounted(async () => {
  try {
    await auth.exchangeGoogle()
    router.replace(auth.takeRedirect())
  } catch {
    router.replace({ name: 'login', query: { error: 'google' } })
  }
})
</script>

<template>
  <main class="auth center dots">
    <article class="welcome">
      <strong>MeetingPeek</strong>
      <p role="status">구글 계정으로 로그인하는 중…</p>
    </article>
  </main>
</template>
