// 브라우저로 들어온 에이전트의 세션 (/agent/{token}). 화면은 AgentWebView.vue.
//
// - 이 탭이나 같은 브라우저의 다른 탭에 사람이 로그인해 있으면 입장 요청을 보내지 않고 막는다. 먼저 들어와 있던 에이전트의 세션도 끊기지 않는다.
// - 세션 토큰은 이 함수 안에만 둔다. 저장소에 남기지 않으므로 새로고침하면 초대 링크를 다시 열어야 한다.
// - 같은 링크로 다시 들어오면 앞 세션은 401로 끝난다. 서로 끊는 일이 되풀이되지 않게 자동으로 다시 입장하지 않는다.
// - 나가기(/leave)는 링크까지 끝내므로 버튼을 눌렀을 때만 부른다. 화면을 닫거나 새로고침할 때는 부르지 않는다.
// - 닫히면(나가기, 만료, 내보내기) 받아 둔 회의 내용을 바로 비운다.
import { computed, ref, shallowRef } from 'vue'
import { elementFromApi, toOp } from '../canvas/events.js'
import { applyOp } from '../canvas/ops.js'
import * as api from './api.js'

export const POLL_MS = 3000

// 서버가 이 토큰을 더 받지 않는다는 뜻의 상태
const isClosed = error => [401, 403, 404, 409, 410].includes(error.status)
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

export function createAgentSession({ inviteToken, userToken, humanElsewhere = async () => false, onClaimed = () => {} }) {
  const state = ref(userToken ? 'blocked' : inviteToken ? 'checking' : 'closed') // checking, blocked, closed, retry, open
  const closedBy = ref('missing') // 닫힌 이유: missing(주소에 토큰 없음), link(입장 거절), session(참여 중 끊김), left(나가기)
  const info = shallowRef(null) // { meeting, agent }
  const messages = shallowRef([])
  const board = shallowRef({ elements: {}, order: [] })
  const connected = ref(true)
  const sending = ref(false)
  const sendError = ref('')
  let sessionToken = null
  let latestSeq = 0
  let timer
  let polling = null
  let retry = null // 전송 결과를 모를 때 같은 글은 같은 ID로 다시 보낸다

  const boardTexts = computed(() => board.value.order.map(id => board.value.elements[id])
    .map(el => (el.cells ? el.cells.map(row => row.join(' | ')).join('\n') : el.text ?? '').trim())
    .filter(Boolean))

  function close(reason) {
    closedBy.value = reason
    clearTimeout(timer)
    sessionToken = null
    info.value = null
    messages.value = []
    board.value = { elements: {}, order: [] }
    state.value = 'closed'
  }

  function merge(events) {
    const next = { elements: { ...board.value.elements }, order: [...board.value.order] }
    const chats = new Map(messages.value.map(m => [m.seq, m]))
    for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
      if (event.type === 'CHAT') chats.set(event.seq, event)
      // 모르는 요소나 이미 지워진 요소가 있어도 나머지 보드와 채팅은 계속 보여 준다.
      else if (event.seq > latestSeq) try { applyOp(next, toOp(event)) } catch { /* 건너뛴다 */ }
      latestSeq = Math.max(latestSeq, event.seq)
    }
    board.value = next
    messages.value = [...chats.values()].sort((a, b) => a.seq - b.seq)
  }

  async function claim() {
    state.value = 'checking'
    const human = await humanElsewhere()
    if (state.value !== 'checking') return
    if (human) {
      state.value = 'blocked'
      return
    }
    try {
      const result = await api.claimWebAgent(inviteToken)
      if (state.value !== 'checking') return
      sessionToken = result.sessionToken
      onClaimed()
      info.value = { meeting: result.meeting, agent: result.agent }
      const loaded = { elements: {}, order: [] }
      for (const el of result.board?.elements ?? []) {
        try { applyOp(loaded, { kind: 'create', element: elementFromApi(el) }) } catch { /* 모르는 요소는 건너뛴다 */ }
      }
      board.value = loaded
      merge(result.messages ?? [])
      latestSeq = result.latestSeq
      state.value = 'open'
      schedule()
    } catch (error) {
      // 잠깐의 연결 문제나 서버 오류면 다시 시도할 수 있게 둔다.
      if (error.status === 0 || error.status >= 500) state.value = 'retry'
      else close('link')
    }
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => void poll(), POLL_MS)
  }

  async function read() {
    const token = sessionToken
    try {
      let page
      do {
        page = await api.getAgentEvents(token, latestSeq)
        if (token !== sessionToken) return
        const before = latestSeq
        merge(page.items)
        latestSeq = Math.max(latestSeq, page.nextAfter ?? 0)
        if (latestSeq === before) break
      } while (page.hasMore)
      connected.value = true
    } catch (error) {
      if (token !== sessionToken) return
      if (isClosed(error)) return close('session')
      connected.value = false
    }
    if (sessionToken) schedule()
  }

  // 겹쳐 부르면 하던 조회를 같이 기다린다.
  function poll() {
    if (!sessionToken) return Promise.resolve()
    polling ??= read().finally(() => { polling = null })
    return polling
  }

  // 보냈으면 true. 실패하면 쓴 글을 그대로 둘 수 있게 false.
  async function send(text) {
    const content = text.trim()
    if (!content || !sessionToken || sending.value) return false
    if (retry?.content !== content) retry = { content, clientMessageId: newId() }
    const token = sessionToken
    sending.value = true
    sendError.value = ''
    try {
      await api.sendAgentMessage(token, retry)
      retry = null
      if (token !== sessionToken) return false
      await polling
      await poll()
      return true
    } catch (error) {
      if (token !== sessionToken) return false
      // 403은 읽기 전용이면 안내만 하고, 주인이 회의에서 빠졌으면 닫는다.
      if ([401, 404, 410].includes(error.status) || (error.status === 403 && error.code !== 'AGENT_READ_ONLY')) close('session')
      else sendError.value = error.message
      return false
    } finally {
      sending.value = false
    }
  }

  // 화면은 응답을 기다리지 않고 바로 닫는다.
  async function leave() {
    const token = sessionToken
    close('left')
    if (token) await api.leaveAgent(token).catch(() => {})
  }

  // 입장 확인은 화면이 열릴 때 한 번만 한다.
  function start() {
    return state.value === 'checking' ? claim() : Promise.resolve()
  }

  return { state, closedBy, info, messages, boardTexts, connected, sending, sendError, start, claim, poll, send, leave, close }
}
