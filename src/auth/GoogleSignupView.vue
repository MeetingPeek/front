<script setup>
// 구글 인증 후 아이디, 비밀번호, 닉네임을 정하는 화면 (12.11 결정)
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import AuthField from './AuthField.vue'
import './auth.css'

const auth = useAuthStore()
const router = useRouter()
const { values, error, isInvalid, formEl, blanks, submit } = useAuthForm(['userid', 'password', 'nickname'])

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['빈 칸을 모두 채워 주세요.', blank]
    if (!/^[a-z0-9]{4,20}$/i.test(values.userid)) return ['아이디는 영문과 숫자 4~20자로 정해 주세요.', ['userid']]
    if (values.password.length < 8) return ['비밀번호는 8자 이상이어야 해요.', ['password']]
  },
  async () => {
    await auth.completeGoogleSignup({ ...values })
    router.replace('/')
  },
)

async function useOtherMethod() {
  auth.pendingGoogle = null
  auth.persist()
  router.push({ name: 'login' })
}
</script>

<template>
  <main class="auth center dots">
    <article class="welcome signup">
      <strong>MeetingPeek</strong>
      <h1>거의 다 됐어요!</h1>
      <p>구글 계정 <b>{{ auth.pendingGoogle?.email }}</b>으로 가입해요.<br>앞으로 쓸 아이디와 비밀번호를 정해 주세요.</p>
      <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
        <AuthField v-model="values.userid" name="userid" label="아이디" autocomplete="username" placeholder="영문과 숫자 4~20자" :invalid="isInvalid('userid')" />
        <AuthField v-model="values.password" name="password" label="비밀번호" type="password" autocomplete="new-password" placeholder="8자 이상" :invalid="isInvalid('password')" />
        <AuthField v-model="values.nickname" name="nickname" label="닉네임" autocomplete="nickname" placeholder="팀원에게 보이는 이름" :invalid="isInvalid('nickname')" />
        <p class="form-error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="auth.busy">{{ auth.busy ? '가입 중…' : '가입 완료' }}</button>
      </form>
      <button type="button" class="back" @click="useOtherMethod">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        다른 방법으로 로그인
      </button>
      <small>가입하면 구글로도, 아이디로도 로그인할 수 있어요.</small>
    </article>
  </main>
</template>
