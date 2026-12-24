// 실제 회의의 복기 상태 (F-015, F-017, F-018). prototype-site의 회의 화면과 같은 방식이다.
//
// - 회의 보드 아래 타임라인은 늘 떠 있다. 실시간 보드일 때는 "N/N · 현재"다.
// - 메시지를 누르거나 타임라인을 움직이면 같은 캔버스가 그 시점 보드(읽기 전용)로 바뀐다. past가 그 순번이다.
//   타임라인을 끝까지 옮겨도 읽기 전용 그대로다. 화면이 갑자기 바뀌지 않도록 "현재로 돌아가기"를 눌러야만 돌아간다.
// - "현재로 돌아가기"는 past를 비운다. 실시간 보드(live.js)는 그동안에도 뒤에서 계속 맞춘다.
//
// 회의를 열 때 이벤트를 처음부터 받고(getAllEvents), 그 뒤에는 회의 채팅 소켓이 받는 이벤트를 이어 붙인다(ingest).
// 과거 요소를 되살릴 때도 현재 보드에 새 생성 요청을 보낼 뿐 과거 기록은 건드리지 않는다.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { getAllEvents } from '../canvas/api.js'
import { shortName } from '../app/slideName.js'
import { shortAgentName } from '../agent/agents.js'
import { boardAt, checkEvents } from './events.js'

// 오류를 화면 문구로 바꾼다. 401은 로그인 화면으로 보내야 해서 따로 표시한다.
export function replayErrorMessage(error) {
  if (error?.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.'
  if (error?.status === 403) return '이 회의 기록을 볼 권한이 없어요.'
  if (error?.status === 404) return '없는 회의예요.'
  if (error?.code === 'NETWORK_ERROR') return '서버에 연결할 수 없어요.'
  if (['MISSING', 'DUPLICATE', 'BAD_SEQ', 'OTHER_MEETING', 'BROKEN', 'UNKNOWN_EVENT'].includes(error?.code)) {
    return '회의 기록이 맞지 않아요.'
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

// 타임라인과 변경 이력에 쓰는 이벤트 설명: "지호 메모 추가", "민준 채팅"
const KIND = { CHAT: '채팅', ELEMENT_CREATE: '추가', ELEMENT_UPDATE: '수정', ELEMENT_DELETE: '삭제' }
const TYPE_NAME = { MEMO: '메모', NOTE: '메모', TEXT: '텍스트', TABLE: '표', RECT: '사각형', ELLIPSE: '원', DIAMOND: '마름모', ARROW: '화살표', STROKE: '펜' }
export function describer(events, nameOf) {
  // 요소 종류는 만든 이벤트에만 있으므로 요소 번호로 찾아 둔다.
  const typeOf = Object.fromEntries(events.filter(e => e.type === 'ELEMENT_CREATE').map(e => [e.el, e.payload?.type]))
  const action = e => (e.type === 'ELEMENT_CREATE' && e.payload?.restoredFrom ? '복원' : KIND[e.type] ?? '')
  const kind = e => (e.type === 'CHAT' ? '채팅' : `${TYPE_NAME[typeOf[e.el]] ?? '요소'} ${action(e)}`.trim())
  const who = e => (e.payload?.agent ? shortAgentName(e.payload.agent) : shortName(nameOf(e.who)))
  return { kind, describe: e => (e ? `${who(e)} ${kind(e)}` : '시작') }
}

// 한 요소의 변경 이력: 그 요소를 바꾼 이벤트들(오래된 것부터).
// 되살린 요소면 원본의 이력을 가져온 시점(restoredFrom.seq)까지 앞에 잇는다. 그 뒤 원본에 생긴 변경은 이 요소의 이력이 아니다.
export function historyOf(events, id) {
  const history = []
  let source = { elementId: id, seq: Infinity }
  while (source) {
    const { elementId, seq } = source
    const own = events.filter(e => e.el != null && String(e.el) === String(elementId) && e.seq <= seq)
    history.unshift(...own)
    const from = own.find(e => e.type === 'ELEMENT_CREATE')?.payload?.restoredFrom
    // 원본은 늘 앞선 순번이다. 맞지 않는 기록이면 더 따라가지 않는다.
    source = from && from.seq < own[0].seq ? from : null
  }
  return history
}

export const useMeetingReplay = meetingId => defineStore('replay:meeting:' + meetingId, () => {
  const auth = useAuthStore()
  const events = ref([])
  const loaded = ref(false)
  const loading = ref(false)
  const error = ref(null)
  const past = ref(null) // 보고 있는 과거 순번. null이면 실시간 보드
  const unit = ref('event')
  const selectedIds = ref([]) // 과거 보드에서 고른 요소들 (가져오기 버튼과 우클릭 메뉴용)
  let request = 0
  let wanted = null // 불러오는 동안 누른 순번

  const total = computed(() => events.value.length)
  const active = computed(() => past.value !== null)
  const pos = computed(() => past.value ?? total.value)
  const current = computed(() => (active.value ? events.value[past.value - 1] ?? null : null))
  const board = computed(() => {
    if (!active.value) return { list: [], elements: {}, error: null }
    try {
      return { ...boardAt(events.value, past.value), error: null }
    } catch (e) {
      return { list: [], elements: {}, error: e }
    }
  })
  const highlightSeq = computed(() => (active.value ? chatAt(events.value, past.value) : null))
  const selected = computed(() => selectedIds.value.map(id => board.value.elements?.[id]).filter(Boolean))
  const errorMessage = computed(() => (error.value ? replayErrorMessage(error.value) : ''))

  // 타임라인 위치를 옮긴다. 끝까지 가도 과거 보드(읽기 전용)로 남는다. 실시간 보드로는 goLive로만 돌아간다.
  function seek(seq) {
    past.value = Math.max(0, Math.min(total.value, seq))
    // 그 시점 보드에 없는 요소는 선택에서 뺀다.
    if (selectedIds.value.length) select(selectedIds.value)
  }

  async function load() {
    const id = ++request
    loading.value = true
    error.value = null
    try {
      const list = checkEvents(await getAllEvents(auth.token, meetingId), { meetingId })
      if (id !== request) return
      events.value = list
      loaded.value = true
      if (wanted != null) seek(wanted)
      else if (past.value !== null) seek(past.value)
    } catch (e) {
      if (id === request) error.value = e
    } finally {
      if (id === request) {
        loading.value = false
        wanted = null
      }
    }
  }

  // 그 순번 시점 보드를 연다(메시지 클릭, ?seq 근거 링크). 아직 받지 않은 순번이면 새로 받은 뒤 옮긴다.
  async function open(seq) {
    selectedIds.value = []
    if (loaded.value && !loading.value && seq <= total.value) return seek(seq)
    wanted = seq
    if (!loading.value) await load()
  }

  function goLive() {
    past.value = null
    selectedIds.value = []
  }

  // 회의 채팅 소켓과 조회로 받은 회의 이벤트를 이어 붙인다. 순번이 비면 처음부터 다시 받는다.
  function ingest(list) {
    if (!loaded.value || loading.value) return
    let gap = false
    for (const event of [...list].sort((a, b) => a.seq - b.seq)) {
      if (event.seq <= total.value) continue
      if (event.seq !== total.value + 1) gap = true
      else events.value.push(event)
    }
    if (gap) void load()
  }

  // 고를 요소들을 정한다. 그 시점 보드에 있는 것만 남긴다.
  function select(ids) {
    selectedIds.value = [...new Set(ids)].filter(id => board.value.elements?.[id])
  }

  function reset() {
    request += 1
    wanted = null
    events.value = []
    loaded.value = false
    loading.value = false
    error.value = null
    past.value = null
    selectedIds.value = []
  }

  return {
    events, loaded, loading, error, past, unit, selectedIds,
    total, active, pos, current, board, highlightSeq, selected, errorMessage,
    load, open, seek, goLive, ingest, select, reset,
  }
})()
