<script setup>
// 이미 있는 아이디 계정에 방금 인증한 구글을 연결합니다. 연결하면 다음부터 둘 다로 로그인할 수 있습니다.
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import { googleStartUrl } from './api.js'
import { checkLoginId, checkPassword } from './rules.js'
import AuthField from './AuthField.vue'
import GoogleButton from './GoogleButton.vue'

const auth = useAuthStore()
const router = useRouter()
const { values, error, errorCode, isInvalid, formEl, blanks, submit } = useAuthForm(['loginId', 'password'])

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['아이디와 비밀번호를 입력해 주세요.', blank]
  },
  async () => {
    await auth.linkGoogle({ ...values })
    router.replace(auth.takeRedirect())
  },
)

const googleAgain = () => location.assign(googleStartUrl)
</script>

<template>
  <h1>기존 계정에 구글 연결</h1>
  <p>쓰던 아이디와 비밀번호를 확인할게요.<br>다음부터는 구글로도 로그인할 수 있어요.</p>
  <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
    <AuthField v-model="values.loginId" name="loginId" label="아이디" autocomplete="username" :clean="checkLoginId" :invalid="isInvalid('loginId')" />
    <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="current-password" :clean="checkPassword" :invalid="isInvalid('password')" />
    <p class="form-error" role="alert">{{ error }}</p>
    <button class="primary" :disabled="auth.busy">{{ auth.busy ? '연결 중…' : '연결하고 로그인' }}</button>
  </form>
  <GoogleButton v-if="errorCode === 'SIGNUP_SESSION_INVALID'" label="구글로 다시 인증하기" @click="googleAgain" />
</template>
