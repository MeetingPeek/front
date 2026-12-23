<script setup>
// 체험 모아보기(/tour)와 체험 한 편(/tour/memo 등).
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TourStage from './TourStage.vue'
import { episodeLocation, leave, openShelf, rememberOrigin } from './entry.js'
import memoClip from './clips/memo.mp4'
import whyClip from './clips/why.mp4'
import planClip from './clips/plan.mp4'
import agentClip from './clips/agent.mp4'
import './tour.css'

const route = useRoute()
const router = useRouter()
const episode = computed(() => route.params.episode || '')
const seen = ref(new Set())
const shelf = ref(null)
// 목록에서 연 체험은 카드 자리에서 펼쳐지게 목록을 뒤에 남겨 둔다.
const shelfOpen = ref(!episode.value)
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches

const inside = [
  { id: 'why', clip: whyClip, title: '이유를 기억하는 메모', note: '왜 바뀌었는지 메모에 물어봐요.' },
  { id: 'plan', clip: planClip, title: '대화가 보드로 정리되는 회의', note: '얘기만 해도 메모가 생겨요.' },
  { id: 'agent', clip: agentClip, title: '내 AI가 같이 앉는 회의', note: '평소 쓰는 AI를 불러요.' },
]

watch(episode, async id => {
  if (!id) shelfOpen.value = true
  await nextTick()
  shelf.value?.querySelectorAll('video').forEach(video => { if (id || calm) video.pause(); else video.play().catch(() => {}) })
})
</script>

<template>
  <div class="tour-page">
    <div v-if="shelfOpen" ref="shelf" :inert="!!episode">
      <header class="top">MeetingPeek<button type="button" class="out" @click="leave(router)">나가기 ✕</button></header>
      <main class="shelf">
        <h1>체험 모아보기</h1>
        <p>하나에 1분이면 끝나요. 체험용이라 실제 화면과 조금 달라요.</p>
        <RouterLink class="card wide" :class="{ seen: seen.has('memo') }" :to="episodeLocation('memo')" @click="rememberOrigin">
          <span class="film"><video :src="memoClip" muted loop playsinline :autoplay="!calm" aria-hidden="true" /><span>▶ 직접 해보기</span></span>
          <p><b>지운 메모가 돌아오는 회의</b><small>늦게 들어가도 바로 따라잡아요.</small></p>
        </RouterLink>
        <h2>회의 밖에서</h2>
        <div class="tiles">
          <RouterLink class="card" :class="{ seen: seen.has('find') }" :to="episodeLocation('find')" @click="rememberOrigin">
            <span class="art"><i>@피크 배달은 왜 뺐지?</i><i>12:14 회의에서 찾았어요</i></span>
            <p><b>지난 회의를 기억하는 채팅</b><small>회의가 끝난 뒤에 물어봐도 돼요.</small></p>
          </RouterLink>
          <RouterLink class="card" :class="{ seen: seen.has('team') }" :to="episodeLocation('team')" @click="rememberOrigin">
            <span class="art link"><i>초대 링크</i><span class="pair"><span class="ava mine">나</span><span class="ava">지호</span></span></span>
            <p><b>링크 하나로 모이는 팀</b><small>팀을 만들고 첫 회의를 열어요.</small></p>
          </RouterLink>
        </div>
        <h2>회의 안에서</h2>
        <div class="tiles">
          <RouterLink v-for="card in inside" :key="card.id" class="card" :class="{ seen: seen.has(card.id) }" :to="episodeLocation(card.id)" @click="rememberOrigin">
            <span class="film"><video :src="card.clip" muted loop playsinline :autoplay="!calm" aria-hidden="true" /></span>
            <p><b>{{ card.title }}</b><small>{{ card.note }}</small></p>
          </RouterLink>
        </div>
      </main>
    </div>
    <TourStage v-if="episode" :key="episode" :episode="episode"
      @exit="leave(router)" @more="openShelf(router)" @start="router.push({ name: 'workspace-chat' })" @done="seen.add(episode)" />
  </div>
</template>
