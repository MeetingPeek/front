<script setup>
import { nicknameInitials } from './nickname.js'

// 이름 끝 두 글자를 넣은 동그라미. 프로토타입 avatar()와 같습니다. 나는 파란색, 다른 사람은 노란색.
const props = defineProps({
  name: { type: String, required: true },
  me: { type: Boolean, default: false },
})
</script>

<template>
  <i :class="['avatar', props.me ? 'blue' : 'yellow']" aria-hidden="true">{{ nicknameInitials(props.name) }}</i>
</template>
