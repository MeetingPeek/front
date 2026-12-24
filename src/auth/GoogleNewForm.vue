<script setup>
// 구글로 새로 가입: 닉네임만 정하면 됩니다. 아이디는 미리 채워 두고 원하면 고칠 수 있습니다.
import { useRouter } from 'vue-router'
import { useAuthStore } from './store.js'
import { useAuthForm } from './form.js'
import { googleStartUrl } from './api.js'
import { cleanLoginId, googleSignupProblem, suggestLoginId } from './rules.js'
import AuthField from './AuthField.vue'
import GoogleButton from './GoogleButton.vue'

const auth = useAuthStore()
const router = useRouter()
const { values, error, errorCode, isInvalid, formEl, blanks, submit } = useAuthForm(['nickname', 'loginId'])
let suggested = values.loginId = suggestLoginId()

const onSubmit = () => submit(
  () => {
    const blank = blanks()
    if (blank.length) return ['빈 칸을 모두 채워 주세요.', blank]
    return googleSignupProblem(values)
  },
  async () => {
    try {
      await auth.signupGoogle({ ...values })
    } catch (e) {
      // 미리 채운 아이디가 겹쳤을 뿐이면 새 아이디로 한 번 더 시도합니다.
      if (e.code !== 'LOGIN_ID_ALREADY_EXISTS' || values.loginId !== suggested) throw e
      suggested = values.loginId = suggestLoginId()
      await auth.signupGoogle({ ...values })
    }
    router.replace(auth.takeRedirect())
  },
)

const googleAgain = () => location.assign(googleStartUrl)
</script>

<template>
  <h1>거의 다 됐어요!</h1>
  <p>팀원에게 보일 닉네임을 정해 주세요.</p>
  <form ref="formEl" class="login-card" novalidate @submit.prevent="onSubmit">
    <AuthField v-model="values.nickname" name="nickname" label="닉네임" autocomplete="nickname" placeholder="팀원에게 보이는 이름" :invalid="isInvalid('nickname')" />
    <AuthField v-model="values.loginId" name="loginId" label="아이디" autocomplete="off" placeholder="영문, 숫자, 특수문자 4~20자" :clean="cleanLoginId" :invalid="isInvalid('loginId')" />
    <p class="notice">친구가 나를 찾을 때 쓰는 아이디예요. 그대로 써도 돼요.</p>
    <p class="form-error" role="alert">{{ error }}</p>
    <button class="primary" :disabled="auth.busy">{{ auth.busy ? '가입 중…' : '시작하기' }}</button>
  </form>
  <GoogleButton v-if="errorCode === 'SIGNUP_SESSION_INVALID'" label="구글로 다시 인증하기" @click="googleAgain" />
</template>
