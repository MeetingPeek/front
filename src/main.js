import { createApp } from 'vue'
// 공통 디자인 토큰은 다른 화면 CSS보다 먼저 읽습니다.
import './app/tokens.css'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import FriendsView from './friend/FriendsView.vue'
import { authRoutes, installAuthGuard } from './auth/routes.js'
import { tourRoutes } from './tour/entry.js'
import { useAuthStore } from './auth/store.js'
import { answerLoginCheck } from './agent/loginCheck.js'
import { useNotificationStore } from './app/notifications.js'
import { installRouteChunkRecovery } from './app/routeChunkRecovery.js'

const workspaceView = () => import('./chat/WorkspaceView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 로그인 뒤 첫 화면은 친구 목록입니다 (12.11 결정).
    { path: '/', name: 'friends', component: FriendsView },
    { path: '/direct-chat/:id(\\d+)', name: 'direct-chat', component: () => import('./chat/DirectChatView.vue') },
    { path: '/chatroom/:id(\\d+)?', name: 'workspace-chat', component: workspaceView },
    { path: '/chatroom/:id(\\d+)/meeting/:meetingId(\\d+)', name: 'workspace-meeting', component: workspaceView },
    { path: '/chatroom/invite/:token', name: 'chat-invite', component: () => import('./chat/InviteView.vue') },
    // AI 에이전트가 브라우저로 들어오는 링크. 들어온 뒤에는 주소에서 토큰을 지워 /agent만 남습니다.
    { path: '/agent/:token?', name: 'agent', component: () => import('./agent/AgentWebView.vue'), meta: { agent: true } },
    ...authRoutes,
    // 1분 체험(튜토리얼). 가짜 데이터로만 움직이고 로그인도 서버도 필요 없습니다.
    ...tourRoutes,
    { path: '/canvas', component: () => import('./canvas/CanvasView.vue') },
    // 복기 예시 (front issue #1). 서버 연동 전 예시 회의로 확인합니다.
    { path: '/replay', component: () => import('./replay/ReplayView.vue') },
    // 없는 주소는 홈으로. 항상 마지막에 둡니다.
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// 가드가 스토어를 쓰므로 pinia를 먼저 붙입니다.
const app = createApp(RouterView).use(createPinia())
installRouteChunkRecovery(router)
installAuthGuard(router)
// 로그인한 동안 친구·초대 실시간 알림을 받습니다. 어느 화면에 있든 배지가 바로 바뀝니다.
useNotificationStore().start()
// 다른 탭에서 열린 에이전트 링크가 이 브라우저에 사람이 로그인해 있는지 물으면 대답합니다.
const auth = useAuthStore()
answerLoginCheck(() => auth.isLoggedIn)
app.use(router).mount('#app')
