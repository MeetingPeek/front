import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Replay from './replay/Replay.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: '/', component: Replay }],
})

createApp(RouterView).use(createPinia()).use(router).mount('#app')
