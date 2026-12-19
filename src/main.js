import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { authRoutes, installAuthGuard } from './auth/routes.js'

const workspaceView = () => import('./chat/WorkspaceView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'workspace-chat' } },
    { path: '/chatroom/:id(\\d+)?', name: 'workspace-chat', component: workspaceView },
    { path: '/chatroom/:id(\\d+)/meeting/:meetingId(\\d+)', name: 'workspace-meeting', component: workspaceView },
    { path: '/chatroom/invite/:token', name: 'chat-invite', component: () => import('./chat/InviteView.vue') },
    ...authRoutes,
    { path: '/canvas', component: () => import('./canvas/CanvasView.vue') },
    // 없는 주소는 홈으로. 항상 마지막에 둡니다.
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// 가드가 스토어를 쓰므로 pinia를 먼저 붙입니다.
const app = createApp(RouterView).use(createPinia())
installAuthGuard(router)
app.use(router).mount('#app')
