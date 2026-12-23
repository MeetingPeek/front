// 피크(회의 도우미) 패널의 공용 틀. 캐치업, 질문, 회의록 같은 기능은 views.js에 화면으로 등록하고
// 열기/닫기, 근거 따라가기, 본 위치는 모두 이 상태를 함께 쓴다. 기능마다 패널을 따로 만들지 않는다.
//
// - 패널은 나만 본다. 여기 상태는 서버나 다른 참여자에게 보내지 않는다(본 위치만 저장).
// - base는 회의에 들어온 순간의 "마지막으로 본 순번"이다. 보는 동안 본 위치를 갱신해도 base는 그대로 둔다.
// - 근거를 누르면 패널이 닫히고 tour(위쪽 띠)로 바뀐다. "목록으로"를 누르면 보던 화면이 그대로 열린다.
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { getLastRead, saveLastRead } from './api.js'

export const SAVE_DELAY = 1000

// 아직 끝나지 않은 본 위치 저장. 회의에서 나오자마자 목록을 받으면 방금 본 내용이 못 본 변경으로 세어지므로,
// 목록은 이 저장을 기다렸다가 받는다. 저장이 늦어도 목록이 막히지 않게 SAVE_WAIT까지만 기다린다.
export const SAVE_WAIT = 2000
const saving = new Set()
export async function seenSaved() {
  if (!saving.size) return
  let timer
  await Promise.race([Promise.all(saving), new Promise(resolve => { timer = setTimeout(resolve, SAVE_WAIT) })])
  clearTimeout(timer)
}

// 근거 목록을 화면에 보이는 순서대로 펼친다. groups: [{ items: [{ summary, sources: [{ seq }] }] }]
export const tourEntries = groups =>
  groups.flatMap(group => group.items.flatMap(item => item.sources.map(({ seq }) => ({ text: item.summary, seq }))))

export const usePeek = meetingId => defineStore('peek:' + meetingId, () => {
  const auth = useAuthStore()
  const replay = useMeetingReplay(meetingId)
  const open = ref(false)
  const view = ref('home')
  const tour = ref(null) // { entries: [{ text, seq, selectEl? }], index }
  const called = ref(false) // 패널을 한 번 열면 "못 본 변경" 말풍선은 더 부르지 않는다
  const base = ref(null) // 불러오기 전이거나 실패하면 null
  const entry = ref(null) // 들어왔을 때의 마지막 순번. 그 뒤의 변경은 보고 있었으므로 못 본 것이 아니다
  const expired = ref(false)
  const visit = ref(0) // 회의에 들어오거나 나갈 때마다 바뀐다. 기능별 store는 이 값을 보고 비운다
  let saved = 0
  let seen = 0 // 실시간 보드에서 본 마지막 순번
  let timer = null
  let loadingBase = null

  const missed = computed(() => (base.value === null || entry.value === null ? []
    : replay.events.filter(e => e.seq > base.value && e.seq <= entry.value && e.who !== auth.user?.userId)))
  const calling = computed(() => !called.value && !open.value && !replay.active && missed.value.length > 0)
  const source = computed(() => tour.value?.entries[tour.value.index] ?? null)

  // 본 위치 기준을 읽는다. 실패하면 false. 다시 시도할 때도 부른다.
  function loadBase() {
    if (base.value !== null) return Promise.resolve(true)
    const now = visit.value
    loadingBase ??= getLastRead(auth.token, meetingId).then(({ seq }) => {
      if (now !== visit.value) return false
      base.value = saved = seq
      return true
    }, error => {
      if (now === visit.value && error.status === 401) expired.value = true
      return false
    }).finally(() => { if (now === visit.value) loadingBase = null })
    return loadingBase
  }

  function save() {
    clearTimeout(timer)
    timer = null
    const seq = seen
    const before = saved
    if (seq <= before) return
    saved = seq
    const request = saveLastRead(auth.token, meetingId, seq).catch(() => {
      if (saved === seq) saved = before // 다음 변경 때 다시 저장한다
    }).finally(() => saving.delete(request))
    saving.add(request)
  }

  // 실시간 보드를 보고 있을 때만 부른다. 기준(base)을 읽기 전에 저장하면 못 본 내용이 0개가 되므로 기다린다.
  function markSeen() {
    if (base.value === null || !replay.loaded || replay.active || replay.total <= saved) return
    seen = replay.total
    timer ??= setTimeout(save, SAVE_DELAY)
  }

  function clear() {
    clearTimeout(timer)
    timer = null
    loadingBase = null
    saved = seen = 0
    open.value = called.value = expired.value = false
    view.value = 'home'
    tour.value = base.value = entry.value = null
    visit.value += 1
  }

  function enter() {
    clear()
    if (replay.loaded) entry.value = replay.total
    return loadBase()
  }

  function leave() {
    if (timer) save()
    clear()
  }

  function show(id = 'home') {
    tour.value = null
    view.value = id
    open.value = called.value = true
  }

  function close() {
    open.value = false
  }

  function toggle() {
    if (open.value) close()
    else show(view.value)
  }

  // selectEl이 있으면 그 시점 보드를 연 뒤 그 요소를 골라 보여 준다. 그사이 다른 근거로 넘어갔으면 고르지 않는다.
  async function startTour(entries, index = 0) {
    const entry = entries[index]
    if (!entry) return
    open.value = false
    tour.value = { entries, index }
    const started = tour.value
    await replay.open(entry.seq)
    if (entry.selectEl != null && tour.value === started) replay.select([String(entry.selectEl)])
  }

  function moveTour(step) {
    if (tour.value) void startTour(tour.value.entries, tour.value.index + step)
  }

  function backToList() {
    tour.value = null
    replay.goLive()
    show(view.value)
  }

  watch(() => replay.loaded, on => {
    if (on && entry.value === null) entry.value = replay.total
  }, { flush: 'sync' })
  // "현재로 돌아가기"를 누르면 띠도 함께 닫는다.
  watch(() => replay.active, on => {
    if (!on) tour.value = null
  })

  return {
    open, view, tour, called, base, entry, expired, visit, missed, calling, source,
    loadBase, markSeen, enter, leave, show, close, toggle, startTour, moveTour, backToList,
  }
})()
