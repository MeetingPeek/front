// 좁은 화면(휴대폰)의 회의 화면: 보드, 채팅, 피크를 아래 탭으로 나눠 한 번에 하나만 크게 보여 준다.
// 넓은 화면에서는 탭이 없고(tab이 null) 원래 배치 그대로다. 휴대폰 전체화면에서도 탭은 그대로 쓴다.
//
// 피크 탭은 피크 패널이 열려 있는지(peek.open)를 그대로 따른다. 못 본 변경 말풍선이나 "왜 이렇게 됐어?"처럼
// 다른 곳에서 패널을 열어도 탭이 맞고, 패널을 닫으면 보던 탭으로 돌아간다.
import { computed, ref, watch } from 'vue'
import { isMyMessage } from '../agent/agents.js'

export function useMeetingTabs({ replay, peek, userId, narrow }) {
  const picked = ref('board')
  const tab = computed(() => (!narrow.value ? null : peek.open ? 'peek' : picked.value))

  function pick(id) {
    if (id === 'peek') {
      if (!peek.open) peek.show(peek.view)
      return
    }
    peek.close()
    picked.value = id
  }

  // 피크 답의 근거를 누르면 그 시점 보드를 보여 준다.
  watch(() => peek.tour, tour => { if (tour) picked.value = 'board' })

  // 채팅이 안 보이는 동안 온 메시지 수. 채팅이 보이는 동안(탭이 없을 때도)에는 계속 본 것으로 친다.
  const seen = ref(null)
  watch(() => [replay.loaded, replay.total, tab.value], () => {
    if (!replay.loaded) seen.value = null
    else if (seen.value === null || tab.value === null || tab.value === 'chat') seen.value = replay.total
  }, { immediate: true, flush: 'sync' })
  const unread = computed(() => (seen.value === null ? 0
    : replay.events.slice(seen.value).filter(e => e.type === 'CHAT' && !isMyMessage(e, userId)).length))

  return { tab, pick, unread }
}
