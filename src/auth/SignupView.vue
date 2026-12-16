<script setup>
// 회원가입 입구. 가입은 구글로만 받습니다 (12.11 결정). 구글 인증 뒤 추가 정보 입력 화면으로 이어집니다.
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import GoogleButton from './GoogleButton.vue'
import './auth.css'

const auth = useAuthStore()
const router = useRouter()
const error = ref('')

async function onGoogle() {
  error.value = ''
  try {
    const result = await auth.loginWithGoogle()
    router.push(result === 'signup' ? { name: 'google-signup' } : '/')
  } catch {
    error.value = '구글 인증에 실패했어요. 잠시 후 다시 시도해 주세요.'
  }
}
</script>

<template>
  <main class="auth center dots">
    <article class="welcome">
      <strong>MeetingPeek</strong>
      <h1>처음 오셨나요?</h1>
      <p>가입은 구글 계정으로 해요.<br>다음 화면에서 아이디와 비밀번호를 정해요.</p>
      <GoogleButton label="구글로 가입하기" :disabled="auth.busy" @click="onGoogle" />
      <p class="form-error" role="alert">{{ error }}</p>
      <small>이미 가입했다면 <RouterLink :to="{ name: 'login' }">로그인</RouterLink>으로 가요.</small>
    </article>
  </main>
</template>
