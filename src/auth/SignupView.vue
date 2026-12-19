<script setup>
// 구글 인증 뒤 아이디, 비밀번호, 닉네임을 정하는 화면 (12.11 결정).
// 신규 회원이면 back이 구글 콜백에서 이 주소로 보냅니다. 가입 세션은 HttpOnly 쿠키라 화면에서는 알 수 없고,
// 세션이 없거나 만료되면 제출할 때 SIGNUP_SESSION_INVALID가 옵니다.
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import { googleStartUrl } from './api.js'
import AuthField from './AuthField.vue'
import GoogleButton from './GoogleButton.vue'
import './auth.css'

const auth = useAuthStore()
const router = useRouter()
const { values, error, errorCode, isInvalid, formEl, blanks, submit } = useAuthForm(['loginId', 'password', 'nickname'])

// back 검증과 같은 기준: 빈칸 불가, 아이디 64자, 닉네임 100자, 비밀번호 UTF-8 72바이트
const bytes = s => new TextEncoder().encode(s).length

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['빈 칸을 모두 채워 주세요.', blank]
    if (values.loginId.trim().length > 64) return ['아이디는 64자까지 쓸 수 있어요.', ['loginId']]
    if (bytes(values.password) > 72) return ['비밀번호가 너무 길어요.', ['password']]
    if (values.nickname.trim().length > 100) return ['닉네임은 100자까지 쓸 수 있어요.', ['nickname']]
  },
  async () => {
    await auth.signup({ ...values })
    router.replace(auth.takeRedirect())
  },
)

function googleAgain() {
  location.assign(googleStartUrl)
}
</script>

<template>
  <main class="auth center dots">
    <article class="welcome signup">
      <strong>MeetingPeek</strong>
      <h1>거의 다 됐어요!</h1>
      <p>구글 인증이 끝났어요.<br>앞으로 쓸 아이디와 비밀번호를 정해 주세요.</p>
      <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
        <AuthField v-model="values.loginId" name="loginId" label="아이디" autocomplete="username" :invalid="isInvalid('loginId')" />
        <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="new-password" :invalid="isInvalid('password')" />
        <AuthField v-model="values.nickname" name="nickname" label="닉네임" autocomplete="nickname" placeholder="팀원에게 보이는 이름" :invalid="isInvalid('nickname')" />
        <p class="form-error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="auth.busy">{{ auth.busy ? '가입 중…' : '가입 완료' }}</button>
      </form>
      <GoogleButton v-if="errorCode === 'SIGNUP_SESSION_INVALID'" label="구글로 다시 인증하기" @click="googleAgain" />
      <button type="button" class="back" @click="router.push({ name: 'login' })">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        다른 방법으로 로그인
      </button>
      <small>가입하면 구글로도, 아이디로도 로그인할 수 있어요.</small>
    </article>
  </main>
</template>
