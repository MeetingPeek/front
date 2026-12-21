// 실제 회의의 복기 상태 (F-015, F-017, F-018). 회의 보드, 타임라인, 회의 채팅이 같은 상태를 읽어 서로 맞춘다.
//
// 복기를 열 때마다 회의 이벤트를 처음부터 전부 다시 받는다(getAllEvents). 회의는 계속 진행 중이라
// 지난번에 받은 목록이 낡았을 수 있어서다. 실시간 편집 보드(live.js)와는 상태를 나누지 않는다.
// 복기는 읽기만 하고, 과거 요소를 되살릴 때도 현재 보드에 새 생성 요청을 보낼 뿐 과거 기록은 건드리지 않는다.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { getAllEvents } from '../canvas/api.js'
import { boardAt, checkEvents } from './events.js'

// 오류를 화면 문구로 바꾼다. 401은 로그인 화면으로 보내야 해서 따로 표시한다.
export function replayErrorMessage(error) {
  if (error?.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.'
  if (error?.status === 403) return '이 회의 기록을 볼 권한이 없어요.'
  if (error?.status === 404) return '없는 회의예요.'
  if (error?.code === 'NETWORK_ERROR') return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  if (['MISSING', 'DUPLICATE', 'BAD_SEQ', 'OTHER_MEETING', 'BROKEN', 'UNKNOWN_EVENT'].includes(error?.code)) {
    return '회의 기록이 맞지 않아요. 다시 불러와 주세요.'
  }
  return '회의 기록을 불러오지 못했어요.'
}

// 강조할 채팅: 지금 위치 또는 그 앞의 가장 가까운 채팅. 위치가 채팅보다 앞이면 null.
export function chatAt(events, pos) {
  return events.findLast(e => e.type === 'CHAT' && e.seq <= pos)?.seq ?? null
}

// URL의 ?seq= 값. 양의 정수가 아니면 null.
export function parseSeq(value) {
  const text = Array.isArray(value) ? value[0] : value
  if (typeof text !== 'string' || !/^\d+$/.test(text)) return null
  const seq = Number(text)
  return seq >= 1 ? seq : null
}

// 과거 요소를 현재 보드에 새로 만들 요소. 화면 ID와 버전은 새로 정해지므로 뺀다.
// 같은 요소가 아직 현재 보드에 있으면 겹치지 않게 조금 비켜 놓는다.
export const RESTORE_OFFSET = 24
export function restoredElement(el, { newId, exists = false }) {
  const { id, version, ...props } = el
  if (exists) {
    props.x = (props.x ?? 0) + RESTORE_OFFSET
    props.y = (props.y ?? 0) + RESTORE_OFFSET
  }
  return { ...props, id: newId() }
}

export const useMeetingReplay = meetingId => defineStore('replay:meeting:' + meetingId, () => {
  const auth = useAuthStore()
  const active = ref(false)
  const loading = ref(false)
  const error = ref(null)
  const events = ref([])
  const pos = ref(0)
  const unit = ref('event')
  const selectedId = ref(null)
  let request = 0

  const total = computed(() => events.value.length)
  const current = computed(() => events.value[pos.value - 1] ?? null)
  const board = computed(() => {
    try {
      return { ...boardAt(events.value, pos.value), error: null }
    } catch (e) {
      return { list: [], elements: {}, error: e }
    }
  })
  const highlightSeq = computed(() => (active.value ? chatAt(events.value, pos.value) : null))
  const selected = computed(() => (selectedId.value ? board.value.elements?.[selectedId.value] ?? null : null))
  const errorMessage = computed(() => (error.value ? replayErrorMessage(error.value) : ''))

  function seek(seq) {
    pos.value = Math.max(0, Math.min(total.value, seq))
    // 다른 시점에는 고른 요소가 없을 수 있다.
    if (selectedId.value && !board.value.elements?.[selectedId.value]) selectedId.value = null
  }

  async function load(seq) {
    const id = ++request
    loading.value = true
    error.value = null
    try {
      const list = checkEvents(await getAllEvents(auth.token, meetingId), { meetingId })
      if (id !== request) return
      events.value = list
      seek(seq ?? list.length)
    } catch (e) {
      if (id !== request) return
      events.value = []
      pos.value = 0
      error.value = e
    } finally {
      if (id === request) loading.value = false
    }
  }

  // 복기를 연다. seq가 없으면 마지막 순번(가장 최근 보드)에서 시작한다.
  // 이미 열려 있고 그 순번까지 받아 두었으면 다시 받지 않고 옮기기만 한다.
  async function open(seq) {
    const loaded = active.value && !loading.value && !error.value && total.value > 0
    active.value = true
    selectedId.value = null
    if (loaded && (seq == null || seq <= total.value)) return seek(seq ?? total.value)
    await load(seq)
  }

  function close() {
    request += 1
    active.value = false
    loading.value = false
    error.value = null
    events.value = []
    pos.value = 0
    selectedId.value = null
  }

  function select(id) {
    selectedId.value = id && board.value.elements?.[id] ? id : null
  }

  return {
    active, loading, error, events, pos, unit, selectedId,
    total, current, board, highlightSeq, selected, errorMessage,
    open, load, seek, close, select,
  }
})()
