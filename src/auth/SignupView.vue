<script setup>
// 처음 온 구글 계정이면 back이 구글 콜백에서 이 주소로 보냅니다.
// 아이디로 이미 가입한 사람이 계정을 하나 더 만들지 않게, 새로 시작할지 기존 아이디에 연결할지 먼저 묻습니다 (12.24 결정).
// 가입 세션은 HttpOnly 쿠키라 화면에서는 알 수 없고, 없거나 만료되면 제출할 때 SIGNUP_SESSION_INVALID가 옵니다.
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import GoogleNewForm from './GoogleNewForm.vue'
import GoogleLinkForm from './GoogleLinkForm.vue'
import BackButton from './BackButton.vue'
import './auth.css'

const router = useRouter()
const mode = ref('') // '' 선택 전 | 'new' 새로 시작 | 'link' 기존 아이디에 연결
</script>

<template>
  <main class="auth center dots">
    <article class="welcome signup">
      <strong>MeetingPeek</strong>
      <template v-if="!mode">
        <h1>MeetingPeek이 처음이신가요?</h1>
        <p>구글 인증이 끝났어요.</p>
        <div class="signup-choice">
          <button type="button" class="outline wide" @click="mode = 'new'">네, 새로 시작할게요</button>
          <button type="button" class="outline wide" @click="mode = 'link'">이미 아이디가 있어요</button>
        </div>
        <small>아이디가 있다면 연결해야 계정이 두 개로 나뉘지 않아요.</small>
        <BackButton label="다른 방법으로 로그인" @click="router.push({ name: 'login' })" />
      </template>
      <template v-else>
        <GoogleNewForm v-if="mode === 'new'" />
        <GoogleLinkForm v-else />
        <BackButton label="이전으로" @click="mode = ''" />
      </template>
    </article>
  </main>
</template>
