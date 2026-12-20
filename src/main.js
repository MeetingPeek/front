import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import FriendsView from './friend/FriendsView.vue'
import { authRoutes, installAuthGuard } from './auth/routes.js'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 로그인 뒤 첫 화면은 친구 목록입니다 (12.11 결정).
    { path: '/', name: 'friends', component: FriendsView },
    { path: '/chatroom/:id(\\d+)?', name: 'workspace-chat', component: () => import('./chat/WorkspaceView.vue') },
    { path: '/chatroom/invite/:token', name: 'chat-invite', component: () => import('./chat/InviteView.vue') },
    ...authRoutes,
    { path: '/canvas', component: () => import('./canvas/CanvasView.vue') },
    // 회의 캔버스 실시간 연결 확인용. 회의 화면(#17)이 들어오면 회의 화면이 CanvasView에 meetingId를 넘긴다.
    {
      path: '/chatroom/:id(\\d+)/meeting/:meetingId(\\d+)/canvas',
      component: () => import('./canvas/CanvasView.vue'),
      props: route => ({ workspaceId: Number(route.params.id), meetingId: Number(route.params.meetingId) }),
    },
    // 복기 예시 (front issue #1). 서버 연동 전 예시 회의로 확인합니다.
    { path: '/replay', component: () => import('./replay/ReplayView.vue') },
    // 없는 주소는 홈으로. 항상 마지막에 둡니다.
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// 가드가 스토어를 쓰므로 pinia를 먼저 붙입니다.
const app = createApp(RouterView).use(createPinia())
installAuthGuard(router)
app.use(router).mount('#app')
