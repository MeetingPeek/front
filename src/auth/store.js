import { defineStore } from 'pinia'
import * as api from './api.js'

// 새로고침해도 mock 로그인이 풀리지 않도록 sessionStorage에 둡니다.
// 토큰 방식이 정해지면 이 저장 방식도 함께 바꿉니다.
const KEY = 'meetingpeek.auth'
const load = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY)) ?? {} } catch { return {} }
}

export const useAuthStore = defineStore('auth', {
  state: () => {
    const saved = load()
    return {
      user: saved.user ?? null,
      // 구글 인증은 끝났지만 아이디, 비밀번호, 닉네임을 아직 정하지 않은 상태
      pendingGoogle: saved.pendingGoogle ?? null,
      busy: false,
    }
  },
  getters: {
    isLoggedIn: s => !!s.user,
  },
  actions: {
    persist() {
      sessionStorage.setItem(KEY, JSON.stringify({ user: this.user, pendingGoogle: this.pendingGoogle }))
    },
    async run(task) {
      this.busy = true
      try { return await task() } finally { this.busy = false }
    },
    async login(form) {
      this.user = await this.run(() => api.loginWithPassword(form))
      this.pendingGoogle = null
      this.persist()
    },
    // 반환값: 'signup'이면 추가 정보 입력이 필요, 'done'이면 로그인 완료
    async loginWithGoogle() {
      const result = await this.run(() => api.loginWithGoogle())
      if (result.isNew) {
        this.pendingGoogle = { email: result.email }
        this.persist()
        return 'signup'
      }
      this.user = result.user
      this.persist()
      return 'done'
    },
    async completeGoogleSignup(form) {
      this.user = await this.run(() => api.completeGoogleSignup(form))
      this.pendingGoogle = null
      this.persist()
    },
    async logout() {
      await this.run(() => api.logout())
      this.user = null
      this.pendingGoogle = null
      this.persist()
    },
  },
})
