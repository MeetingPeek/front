<script setup>
// "주인의 서비스". 주인 닉네임이 길면 그 부분만 줄이고 "의 서비스"는 늘 보인다.
import { displayNickname } from '../app/nickname.js'
import SlideName from '../app/SlideName.vue'

defineProps({ agent: { type: Object, required: true } })
</script>

<template>
  <b class="agent-name"><SlideName>{{ displayNickname(agent.ownerNickname) }}</SlideName><span>의 {{ agent.serviceName }}</span></b>
</template>
