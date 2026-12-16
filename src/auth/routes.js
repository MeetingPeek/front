import { useAuthStore } from './store.js'

// meta.guest: 로그인하지 않은 사람만 보는 화면. 로그인한 상태로 오면 홈으로 보냅니다.
export const authRoutes = [
  { path: '/login', name: 'login', component: () => import('./LoginView.vue'), meta: { guest: true } },
  { path: '/signup', name: 'signup', component: () => import('./SignupView.vue'), meta: { guest: true } },
  { path: '/signup/google', name: 'google-signup', component: () => import('./GoogleSignupView.vue'), meta: { guest: true, needsGoogle: true } },
]

// meta.guest가 없는 화면은 모두 로그인이 필요합니다.
export function installAuthGuard(router) {
  router.beforeEach(to => {
    const auth = useAuthStore()
    if (to.meta.guest) {
      if (auth.isLoggedIn) return '/'
      if (to.meta.needsGoogle && !auth.pendingGoogle) return { name: 'signup' }
      return true
    }
    if (!auth.isLoggedIn) {
      return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
    }
    return true
  })
}
