import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Home from './Home.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/replay', component: () => import('./replay/Replay.vue') },
  ],
})

createApp(RouterView).use(createPinia()).use(router).mount('#app')
