<script setup>
// 에이전트 아바타: 네모 안에서 빼꼼 내다보는 캐릭터. 서비스를 비우면 "다른 에이전트"의 + 타일.
import { computed } from 'vue'
import ChatIcon from '../chat/ChatIcon.vue'
import { agentColors } from './agents.js'
import './agent.css'

const props = defineProps({ service: { type: String, default: '' } })
const colors = computed(() => agentColors(props.service))
</script>

<template>
  <span class="agent-avatar" :class="{ blank: !service }" aria-hidden="true">
    <ChatIcon v-if="!service" name="plus" />
    <svg v-else viewBox="0 0 32 32" :style="{ background: colors[0] }">
      <circle cx="16" cy="25" r="13" :fill="colors[1]" />
      <g fill="white"><circle cx="11.5" cy="20" r="3.8" /><circle cx="20.5" cy="20" r="3.8" /></g>
      <g fill="var(--ink)"><circle cx="12.5" cy="19.2" r="2" /><circle cx="21.5" cy="19.2" r="2" /></g>
    </svg>
  </span>
</template>
