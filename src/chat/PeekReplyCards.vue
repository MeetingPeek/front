<script setup>
import { computed } from 'vue'
import { sourceLabel } from './peekReply.js'

const props = defineProps({
  roomId: { type: Number, required: true },
  cards: { type: Array, required: true },
})

const shown = computed(() => props.cards.map(card => ({
  ...card, sources: card.sources.map(source => ({ seq: source.seq, ...sourceLabel(source.label) })),
})))
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' })
const meetingLocation = (meetingId, seq) => ({
  name: 'workspace-meeting',
  params: { id: props.roomId, meetingId },
  query: seq ? { seq, from: 'common' } : {},
})
</script>

<template>
  <ul class="peek-reply-cards" aria-label="피크가 찾은 회의">
    <li v-for="card in shown" :key="card.meetingId" class="peek-reply-card">
      <RouterLink class="peek-meeting-link" :to="meetingLocation(card.meetingId)">
        <strong>{{ card.title }}</strong>
        <time :datetime="card.createdAt">{{ date.format(new Date(card.createdAt)) }}</time>
      </RouterLink>
      <p v-if="card.participants.length">
        <b>기록 참여</b> {{ card.participants.join(', ') }}
      </p>
      <ul v-if="card.sources.length" class="peek-sources" aria-label="회의 근거">
        <li v-for="source in card.sources" :key="source.seq">
          <RouterLink :to="meetingLocation(card.meetingId, source.seq)">
            <small v-if="source.meta">{{ source.meta }}</small>
            <span v-if="source.text">{{ source.text }}</span>
          </RouterLink>
        </li>
      </ul>
    </li>
  </ul>
</template>
