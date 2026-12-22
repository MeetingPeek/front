<script setup>
// 근거가 달린 항목 목록. 누르면 그 항목의 첫 근거 시점으로 가고, 위쪽 띠에서 앞뒤 근거로 넘긴다.
// groups: [{ id, title, items: [{ summary, sources: [{ seq }] }] }]. title이 없으면 제목 없이 항목만 보인다.
import { computed } from 'vue'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { tourEntries, usePeek } from './store.js'
import PeekIcon from './PeekIcon.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  groups: { type: Array, required: true },
  timeOf: { type: Function, required: true },
})
const peek = usePeek(props.meetingId)
const replay = useMeetingReplay(props.meetingId)
// 시각은 서버 글자 대신 회의 기록의 시각을 이 브라우저 시간대로 보여 준다.
const time = item => {
  const at = replay.events[item.sources[0]?.seq - 1]?.at
  return at ? props.timeOf(at) : ''
}
// 항목마다 펼친 근거 목록에서 첫 근거의 위치
const rows = computed(() => {
  let next = 0
  return props.groups.map(group => ({
    ...group,
    items: group.items.map(item => {
      const start = next
      next += item.sources.length
      return { ...item, start }
    }),
  }))
})
</script>

<template>
  <template v-for="group in rows" :key="group.id">
    <h4 v-if="group.title" :data-kind="group.id">{{ group.title }}</h4>
    <button v-for="item in group.items" :key="item.start + item.summary" type="button" class="peek-source"
      :disabled="!item.sources.length" @click="peek.startTour(tourEntries(groups), item.start)">
      <time v-if="time(item)">{{ time(item) }}</time>
      <span>{{ item.summary }}</span>
      <small v-if="item.sources.length > 1">근거 {{ item.sources.length }}</small>
      <PeekIcon d="m9 6 6 6-6 6" />
    </button>
  </template>
</template>
