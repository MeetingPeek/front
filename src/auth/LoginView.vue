<script setup>
// 가입은 구글이나 아이디 중 하나로 합니다 (12.24 결정). 아이디 가입은 IdSignupView로 보냅니다.
// 구글 버튼은 신규와 기존 회원 모두 같은 주소로 보냅니다. 신규면 back이 /signup으로 이어 줍니다.
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { safePath, useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import { googleStartUrl } from './api.js'
import { checkLoginId, checkPassword } from './rules.js'
import AuthField from './AuthField.vue'
import LoginBuddy from './LoginBuddy.vue'
import GoogleButton from './GoogleButton.vue'
import { episodeLocation } from '../tour/entry.js'
import './auth.css'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { values, error, isInvalid, formEl, blanks, submit, fail } = useAuthForm(['loginId', 'password'])

const keep = ref(false)

const next = () => safePath(route.query.redirect)

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['아이디와 비밀번호를 입력해 주세요.', blank]
  },
  async () => {
    await auth.login({ ...values }, keep.value)
    router.replace(next())
  },
)

function onSignup() {
  auth.rememberKeep(keep.value)
  router.push({ name: 'signup-id', query: next() === '/' ? {} : { redirect: next() } })
}

function onGoogle() {
  auth.rememberRedirect(next())
  auth.rememberKeep(keep.value)
  location.assign(googleStartUrl)
}

// 구글 인증을 취소했거나 실패하면 back이 /login?error=google로 보냅니다.
onMounted(() => {
  if (route.query.error === 'google') fail('구글 로그인에 실패했어요. 다시 시도해 주세요.')
})
</script>

<template>
  <main class="auth center dots">
    <article class="welcome">
      <strong>MeetingPeek</strong>
      <h1>놓친 회의도 한눈에.</h1>
      <p>대화와 보드를 함께 되짚어 보세요.</p>
      <RouterLink :to="episodeLocation('memo')" class="try-tour">가입 없이 1분 체험해보기</RouterLink>
      <div class="login-action">
        <div><LoginBuddy /></div>
        <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
          <AuthField v-model="values.loginId" name="loginId" label="아이디" autocomplete="username" :clean="checkLoginId" :invalid="isInvalid('loginId')" />
          <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="current-password" :clean="checkPassword" :invalid="isInvalid('password')" />
          <label class="keep"><input v-model="keep" type="checkbox" name="keep">로그인 유지 <small>최대 12시간</small></label>
          <p class="form-error" role="alert">{{ error }}</p>
          <button class="primary" :disabled="auth.busy">{{ auth.busy ? '확인 중…' : '로그인' }}</button>
        </form>
      </div>
      <div class="or">또는</div>
      <GoogleButton :disabled="auth.busy" @click="onGoogle" />
      <button type="button" class="outline wide" :disabled="auth.busy" @click="onSignup">아이디로 회원가입</button>
      <small>처음이라면 둘 중 편한 방법으로 가입하세요.</small>
    </article>
  </main>
</template>
