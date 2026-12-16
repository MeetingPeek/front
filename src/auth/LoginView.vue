<script setup>
// 가입은 구글로만 받고, 가입 후에는 아이디/비밀번호와 구글 둘 다로 로그인합니다 (12.11 결정).
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import AuthField from './AuthField.vue'
import LoginBuddy from './LoginBuddy.vue'
import GoogleButton from './GoogleButton.vue'
import './auth.css'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { values, error, isInvalid, formEl, blanks, submit, fail } = useAuthForm(['userid', 'password'])

const next = () => (typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/')

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['아이디와 비밀번호를 입력해 주세요.', blank]
  },
  async () => {
    await auth.login({ ...values })
    router.replace(next())
  },
)

async function onGoogle() {
  try {
    const result = await auth.loginWithGoogle()
    router.push(result === 'signup' ? { name: 'google-signup' } : next())
  } catch {
    fail('구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.')
  }
}
</script>

<template>
  <main class="auth center dots">
    <article class="welcome">
      <strong>MeetingPeek</strong>
      <h1>놓친 회의도 한눈에.</h1>
      <p>대화와 보드를 함께 되짚어 보세요.</p>
      <div class="login-action">
        <div><LoginBuddy /></div>
        <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
          <AuthField v-model="values.userid" name="userid" label="아이디" autocomplete="username" :invalid="isInvalid('userid')" />
          <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="current-password" :invalid="isInvalid('password')" />
          <p class="form-error" role="alert">{{ error }}</p>
          <button class="primary" :disabled="auth.busy">{{ auth.busy ? '확인 중…' : '로그인' }}</button>
        </form>
      </div>
      <div class="or">또는</div>
      <GoogleButton :disabled="auth.busy" @click="onGoogle" />
      <small>처음이라면 <RouterLink :to="{ name: 'signup' }">회원가입</RouterLink>에서 구글로 가입해요.</small>
    </article>
  </main>
</template>
