import { useAuthStore } from './store.js'

// meta.guest: 로그인하지 않은 사람만 보는 화면. 로그인한 상태로 오면 홈으로 보냅니다.
// /signup과 /auth/callback은 back이 구글 인증 뒤 돌려보내는 주소라서 경로를 바꾸면 back과 함께 바꿔야 합니다.
export const authRoutes = [
  { path: '/login', name: 'login', component: () => import('./LoginView.vue'), meta: { guest: true } },
  { path: '/signup/id', name: 'signup-id', component: () => import('./IdSignupView.vue'), meta: { guest: true } },
  { path: '/signup', name: 'signup', component: () => import('./SignupView.vue'), meta: { guest: true } },
  { path: '/auth/callback', name: 'auth-callback', component: () => import('./AuthCallbackView.vue'), meta: { guest: true } },
]

// meta.guest가 없는 화면은 모두 로그인이 필요합니다.
// meta.agent(에이전트 링크)는 예외입니다. 사람 로그인을 요구하지도, 확인하지도 않고 화면(AgentWebView)이 직접 막습니다.
// meta.open(1분 체험)도 예외입니다. 가짜 데이터만 보여 주므로 누구나 볼 수 있습니다.
export async function authGuard(to, auth) {
  if (to.meta.agent || to.meta.open) return true
  await auth.restore()
  if (to.meta.guest) return auth.isLoggedIn ? '/' : true
  if (!auth.isLoggedIn) {
    return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  }
  return true
}

export function installAuthGuard(router) {
  router.beforeEach(to => authGuard(to, useAuthStore()))
}
