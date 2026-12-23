<script setup>
// 버린 아이디어 화면. 회의 기록에서 바로 꺼내므로 AI를 기다리지 않는다.
import { computed, watch } from 'vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { extractLostIdeas } from './lostIdeas.js'
import LostIdeaCards from './LostIdeaCards.vue'
import PeekStatus from './PeekStatus.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  timeOf: { type: Function, required: true },
})
const emit = defineEmits(['busy'])
const replay = useMeetingReplay(props.meetingId)
const items = computed(() => extractLostIdeas(replay.events))

watch(() => replay.loading, on => emit('busy', on), { immediate: true })
if (!replay.loaded && !replay.loading) void replay.load()
</script>

<template>
  <template v-if="replay.loaded">
    <template v-if="items.length">
      <h3>지운 아이디어 {{ items.length }}개를 찾았어요.</h3>
      <LostIdeaCards :meeting-id="meetingId" :items="items" :time-of="timeOf" show-why />
    </template>
    <div v-else class="peek-none"><p>이 회의에서 지운 메모나 아이디어가 없어요.</p></div>
  </template>
  <PeekStatus v-else :loading="replay.loading" :error="replay.errorMessage" @retry="replay.load()" />
</template>
