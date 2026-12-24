<script setup>
// 구글 없이 아이디로 가입하는 화면 (12.24 결정). 가입하면 바로 로그인됩니다.
import { useRoute, useRouter } from 'vue-router'
import { safePath, useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import { googleStartUrl } from './api.js'
import { cleanLoginId, cleanPassword, signupProblem } from './rules.js'
import AuthField from './AuthField.vue'
import BackButton from './BackButton.vue'
import GoogleButton from './GoogleButton.vue'
import './auth.css'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { values, error, isInvalid, formEl, blanks, submit } = useAuthForm(['loginId', 'password', 'confirmPassword', 'nickname'])

const next = () => safePath(route.query.redirect)

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['빈 칸을 모두 채워 주세요.', blank]
    return signupProblem(values)
  },
  async () => {
    const { loginId, password, nickname } = values
    await auth.signupLocal({ loginId, password, nickname })
    router.replace(next())
  },
)

function onGoogle() {
  auth.rememberRedirect(next())
  location.assign(googleStartUrl)
}
</script>

<template>
  <main class="auth center dots">
    <article class="welcome signup">
      <strong>MeetingPeek</strong>
      <h1>아이디로 회원가입</h1>
      <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
        <AuthField v-model="values.loginId" name="loginId" label="아이디" autocomplete="username" placeholder="영문, 숫자, 특수문자 4~20자" :clean="cleanLoginId" :invalid="isInvalid('loginId')" />
        <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="new-password" placeholder="영문, 숫자, 특수문자 8자 이상" :clean="cleanPassword" :invalid="isInvalid('password')" />
        <AuthField v-model="values.confirmPassword" name="confirmPassword" label="비밀번호 확인" type="password" autocomplete="new-password" placeholder="한 번 더 입력해 주세요" :clean="cleanPassword" :invalid="isInvalid('confirmPassword')" />
        <AuthField v-model="values.nickname" name="nickname" label="닉네임" autocomplete="nickname" placeholder="팀원에게 보이는 이름" :invalid="isInvalid('nickname')" />
        <p class="notice">비밀번호를 잊으면 계정을 되찾을 수 없어요. 꼭 기억해 주세요.</p>
        <p class="form-error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="auth.busy">{{ auth.busy ? '가입 중…' : '가입 완료' }}</button>
      </form>
      <div class="or">구글로 가입한 적이 있나요?</div>
      <GoogleButton label="구글로 로그인" :disabled="auth.busy" @click="onGoogle" />
      <BackButton label="로그인으로 돌아가기" @click="router.push({ name: 'login', query: route.query })" />
    </article>
  </main>
</template>
