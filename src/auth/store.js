import { defineStore } from 'pinia'
import * as api from './api.js'

// accessToken은 탭을 닫으면 사라지도록 sessionStorage에 둡니다. 토큰은 기본 12시간이고 자동 재발급은 없습니다.
// 사용자 정보는 저장하지 않고 새로고침 때 GET /api/user/me로 다시 확인합니다.
const TOKEN_KEY = 'meetingpeek.token'
// 구글 인증으로 다른 사이트에 다녀오는 동안 원래 가려던 주소를 기억합니다.
const REDIRECT_KEY = 'meetingpeek.redirect'

// 앱 안의 경로만 허용합니다. '//다른주소'처럼 바깥으로 나가는 값은 버립니다.
export const safePath = value => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/')

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: sessionStorage.getItem(TOKEN_KEY),
    user: null,
    busy: false,
  }),
  getters: {
    isLoggedIn: s => !!s.token && !!s.user,
  },
  actions: {
    setToken(token) {
      this.token = token
      if (token) sessionStorage.setItem(TOKEN_KEY, token)
      else sessionStorage.removeItem(TOKEN_KEY)
    },
    clear() {
      this.setToken(null)
      this.user = null
    },
    async run(task) {
      this.busy = true
      try { return await task() } finally { this.busy = false }
    },
    // 토큰을 받으면 /me로 사용자를 확인한 뒤에야 로그인 상태가 됩니다.
    async accept({ accessToken }) {
      this.setToken(accessToken)
      try {
        this.user = await api.me(accessToken)
      } catch (e) {
        this.clear()
        throw e
      }
    },
    // 새로고침 뒤 저장된 토큰으로 사용자를 다시 불러옵니다. 401이면 토큰을 버립니다.
    async restore() {
      if (!this.token || this.user) return
      try {
        this.user = await api.me(this.token)
      } catch (e) {
        if (e.status === 401) this.clear()
      }
    },
    login(form) {
      return this.run(async () => this.accept(await api.login(form)))
    },
    signup(form) {
      return this.run(async () => this.accept(await api.signup(form)))
    },
    exchangeGoogle() {
      return this.run(async () => this.accept(await api.exchangeGoogle()))
    },
    // 서버 호출이 실패해도 이 브라우저에서는 로그아웃합니다.
    async logout() {
      const token = this.token
      await this.run(() => api.logout(token)).catch(() => {})
      this.clear()
    },
    // 로그아웃과 달리 서버가 거절하면(방장, 네트워크 등) 로그인을 그대로 두고 오류를 넘깁니다.
    async withdraw() {
      await this.run(() => api.withdraw(this.token))
      this.clear()
    },
    rememberRedirect(path) {
      sessionStorage.setItem(REDIRECT_KEY, safePath(path))
    },
    takeRedirect() {
      const path = sessionStorage.getItem(REDIRECT_KEY)
      sessionStorage.removeItem(REDIRECT_KEY)
      return safePath(path)
    },
  },
})
