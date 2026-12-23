<script setup>
// 멤버 초대 창 맨 아래 한 줄. 에이전트 API가 없는 서버에서는 보이지 않는다.
import { computed } from 'vue'
import ChatIcon from '../chat/ChatIcon.vue'
import { useMeetingAgents } from './store.js'
import { shortAgentName } from './agents.js'
import './agent.css'

const props = defineProps({ meetingId: { type: Number, required: true } })
defineEmits(['open'])
const agents = useMeetingAgents(props.meetingId)
const status = computed(() => {
  const [first, ...more] = agents.joined
  if (more.length) return `${more.length + 1}개 참여 중`
  if (first) return `${shortAgentName(first)} 참여 중`
  const [waiting] = agents.visible
  return waiting ? `${waiting.serviceName} 기다리는 중` : '내가 쓰는 에이전트를 이 회의에 불러요'
})
</script>

<template>
  <button v-if="agents.available" type="button" class="agent-entry" @click="$emit('open')">
    <span class="agent-grow"><b>AI 에이전트</b><small>{{ status }}</small></span><ChatIcon name="back" />
  </button>
</template>
