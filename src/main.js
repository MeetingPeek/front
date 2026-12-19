import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Home from './Home.vue'
import { authRoutes, installAuthGuard } from './auth/routes.js'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Home },
    ...authRoutes,
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// 가드가 스토어를 쓰므로 pinia를 먼저 붙입니다.
const app = createApp(RouterView).use(createPinia())
installAuthGuard(router)
app.use(router).mount('#app')
