import { defineStore } from 'pinia'
import * as api from './api.js'
import { displayNickname } from '../app/nickname.js'

// accessToken은 탭을 닫으면 사라지도록 sessionStorage에 둡니다. '로그인 유지'를 고르면 localStorage에 둡니다.
// 어느 쪽이든 토큰은 기본 12시간이고 자동 재발급은 없습니다.
// 사용자 정보는 저장하지 않고 새로고침 때 GET /api/user/me로 다시 확인합니다.
const TOKEN_KEY = 'meetingpeek.token'
// 구글 인증으로 다른 사이트에 다녀오는 동안 원래 가려던 주소를 기억합니다.
const REDIRECT_KEY = 'meetingpeek.redirect'

// 구글 로그인에서도 '로그인 유지' 선택을 이어 갑니다.
const KEEP_KEY = 'meetingpeek.keep'

// 브라우저가 localStorage를 막아도 로그인은 되어야 합니다.
const local = {
  get() { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } },
  set(token) { try { localStorage.setItem(TOKEN_KEY, token); return true } catch { return false } },
  remove() { try { localStorage.removeItem(TOKEN_KEY) } catch { /* 저장된 것도 없다 */ } },
}

// 앱 안의 경로만 허용합니다. '//다른주소'처럼 바깥으로 나가는 값은 버립니다.
export const safePath = value => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/')

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: sessionStorage.getItem(TOKEN_KEY) ?? local.get(),
    user: null,
    busy: false,
  }),
  getters: {
    isLoggedIn: s => !!s.token && !!s.user,
    // 구글로만 가입한 회원은 바꿀 비밀번호가 없습니다. hasPassword를 보내지 않는 예전 back에서는 있다고 봅니다.
    hasPassword: s => s.user?.hasPassword !== false,
    // 화면에 보여 줄 내 이름. 원래 닉네임(user.nickname)은 닉네임 변경 창에서만 씁니다.
    displayName: s => displayNickname(s.user?.nickname, s.user?.loginId),
  },
  actions: {
    setToken(token, keep = false) {
      // 다른 탭에서 새로 로그인해 둔 토큰은 지우지 않습니다.
      if (token || local.get() === this.token) local.remove()
      sessionStorage.removeItem(TOKEN_KEY)
      this.token = token
      if (token && !(keep && local.set(token))) sessionStorage.setItem(TOKEN_KEY, token)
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
    async accept({ accessToken }, keep) {
      this.setToken(accessToken, keep)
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
    login(form, keep = false) {
      return this.run(async () => this.accept(await api.login(form), keep))
    },
    signupLocal(form) {
      return this.run(async () => this.accept(await api.signupLocal(form), this.keepChoice()))
    },
    signupGoogle(form) {
      return this.run(async () => this.accept(await api.signupGoogle(form), this.keepChoice()))
    },
    linkGoogle(form) {
      return this.run(async () => this.accept(await api.linkGoogle(form), this.keepChoice()))
    },
    exchangeGoogle() {
      return this.run(async () => this.accept(await api.exchangeGoogle(), this.keepChoice()))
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
    async rename(nickname) {
      const token = this.token
      const profile = await this.run(() => api.rename(token, nickname.trim()))
      // 기다리는 동안 계정이 바뀌었으면 새 계정의 이름을 덮어쓰지 않습니다.
      if (token === this.token && this.user) this.user.nickname = profile.nickname
    },
    async changePassword(form) {
      await this.run(() => api.changePassword(this.token, form))
    },
    rememberKeep(keep) {
      sessionStorage.setItem(KEEP_KEY, keep ? '1' : '0')
    },
    keepChoice() {
      return sessionStorage.getItem(KEEP_KEY) === '1'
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
