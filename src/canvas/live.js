// 회의 캔버스를 서버와 실시간으로 잇는다. 동기화(sync.js), 보내기(outbox.js), 커서와 펜(presence.js)을 소켓(socket.js)에 연결한다.
// CanvasView가 meetingId를 받았을 때만 쓴다. 회의가 아닌 캔버스는 지금처럼 이 브라우저 안에서만 편집한다.
import { computed, onBeforeUnmount, ref } from 'vue'
import { getCanvas, getEvents, getParticipants } from './api.js'
import { createCanvasSync } from './sync.js'
import { createOutbox } from './outbox.js'
import { createParticipants, createPresence, createStrokeSender } from './presence.js'
import { useMeetingParticipants } from './participants.js'
import { openMeetingSocket } from './socket.js'
import { listMembers } from '../chat/api.js'

const TICK = 50 // 커서와 펜 미리보기를 보내는 간격(ms)
const OVERWRITE_WINDOW = 3000 // 이 안에 다른 사람이 같은 속성을 바꾸면 덮어썼다고 알린다
const COLORS = ['#e5484d', '#2f80ed', '#12a594', '#f76b15', '#8e4ec6', '#d6409f']
export const colorFor = who => COLORS[Math.abs(who) % COLORS.length]

export const newOpId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

function errorText(e) {
  if (e?.code === 'ERR_ELEMENT_DELETED') return '다른 참여자가 지운 요소예요. 바꾼 내용은 저장되지 않았어요.'
  if (e?.code === 'ERR_ELEMENT_VERSION_CONFLICT') return '그사이 다른 참여자가 바꾼 요소예요. 최신 내용을 확인하고 다시 해 주세요.'
  if (e?.code === 'SYNC_GAP' || e?.code === 'UNKNOWN_EVENT') return '보드가 서버와 달라져서 다시 불러왔어요.'
  if (e?.status === 403) return '이 회의에 들어갈 수 없어요.'
  if (e?.status === 404) return '없는 회의예요.'
  if (e?.code === 'NETWORK_ERROR') return '서버에 연결할 수 없어요.'
  return e?.message || '저장하지 못했어요.'
}

export function useLiveCanvas({ meetingId, workspaceId, store, token, me }) {
  const status = ref('connecting') // connecting | live | offline | closed
  const notice = ref('')
  const unsavedText = ref(new Map())
  const rev = ref(0) // 확정 전 편집이 바뀔 때
  const presenceRev = ref(0) // 커서와 임시 선이 바뀔 때
  const names = ref(new Map())
  const bump = () => (rev.value += 1)
  let noticeTimer = null

  function showNotice(text) {
    notice.value = text
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (notice.value = ''), 4000)
  }

  const outbox = createOutbox({ send: body => socket.sendEdit(body), newOpId })
  const presence = createPresence({ me })
  // 회의 접속자: 구독 직후 목록을 받고 JOIN/LEAVE로 맞춘다. 회의 헤더도 같은 목록을 본다.
  const participants = createParticipants({ me })
  const online = useMeetingParticipants(meetingId)
  const showOnline = () => online.set(participants.list())
  let participantRequest = 0
  function loadParticipants() {
    const id = ++participantRequest
    participants.begin()
    getParticipants(token, meetingId)
      .then(list => list.map(p => p.userId), () => [])
      .then(ids => {
        if (id !== participantRequest) return
        participants.load(ids)
        showOnline()
      })
  }
  const lastMine = new Map() // 요소 ID → { at, keys } 내가 마지막으로 바꾼 속성

  function onEvent(event) {
    if (presence.confirmed(event)) presenceRev.value += 1
    if (outbox.settle(sync.lastSeq)) bump()
    const el = String(event.el)
    if (event.type === 'ELEMENT_UPDATE') {
      const keys = Object.keys(event.payload?.data ?? {})
      if (event.who === me) {
        lastMine.set(el, { at: Date.now(), keys })
      } else {
        const mine = lastMine.get(el)
        if (mine && Date.now() - mine.at < OVERWRITE_WINDOW && keys.some(k => mine.keys.includes(k))) {
          showNotice('다른 참여자가 같은 요소를 바로 뒤에 바꿨어요. 나중에 바꾼 내용이 남아요.')
        }
      }
    } else if (event.type === 'ELEMENT_DELETE') {
      lastMine.delete(el)
    }
  }

  const sync = createCanvasSync({
    store,
    loadCanvas: () => getCanvas(token, meetingId),
    loadEvents: after => getEvents(token, meetingId, { after }),
    onError: e => showNotice(errorText(e)),
    onEvent,
  })

  const afterSync = () => {
    if (outbox.settle(sync.lastSeq)) bump()
  }

  let started = false
  const socket = openMeetingSocket({
    token,
    meetingId,
    onConnect() {
      status.value = 'live'
      presence.clear()
      presenceRev.value += 1
      loadParticipants()
      if (!started) {
        started = true
        sync.start().then(afterSync, e => {
          // 권한이 없거나 없는 회의면 다시 연결해도 소용없다.
          if ([401, 403, 404].includes(e?.status)) close()
        })
      } else {
        sync.reconnect().then(afterSync)
      }
      outbox.setConnected(true)
    },
    onClose() {
      if (status.value !== 'closed') status.value = 'offline'
      outbox.setConnected(false)
    },
    onEvent: event => sync.receive(event).then(afterSync),
    onPreview(live) {
      if (participants.handle(live)) showOnline()
      if (presence.handle(live)) presenceRev.value += 1
    },
    onAck(message) {
      if (message.meetingId !== meetingId) return
      const result = outbox.ack(message)
      if (!result) return
      bump()
      if (result.error) {
        for (const { op, opId } of result.dropped) {
          if (op.kind === 'update' && Object.hasOwn(op.changes, 'text')) {
            unsavedText.value.set(opId, op.changes.text)
          } else {
            const cells = op.kind === 'create' ? op.element.cells : op.changes?.cells
            if (cells) unsavedText.value.set(opId, cells.map(row => row.join('\t')).join('\n'))
          }
        }
        showNotice(errorText(result.error))
        if (sync.lastSeq !== null && ['ERR_ELEMENT_VERSION_CONFLICT', 'ERR_ELEMENT_DELETED'].includes(result.error.code)) {
          sync.reconnect().then(afterSync)
        }
      } else sync.receive(result.event).then(afterSync)
    },
    onError: e => showNotice(errorText(e)),
  })

  if (workspaceId != null) {
    listMembers(token, workspaceId)
      .then(list => (names.value = new Map(list.map(m => [m.userId, m.nickname]))))
      .catch(() => {})
  }

  // 커서와 펜은 일정 간격으로 모아 보낸다. 오래된 커서와 임시 선도 여기서 지운다.
  let cursor = null
  let sentCursor = null
  let stroke = null
  let ticks = 0
  const timer = setInterval(() => {
    stroke?.flush()
    if (cursor && cursor !== sentCursor && socket.sendPreview({ type: 'CURSOR', points: [cursor] })) sentCursor = cursor
    if (++ticks % 20 === 0 && presence.prune()) presenceRev.value += 1
  }, TICK)

  function close() {
    status.value = 'closed'
    clearInterval(timer)
    clearTimeout(noticeTimer)
    sync.stop()
    socket.close()
    participantRequest += 1
    online.reset()
  }

  onBeforeUnmount(() => {
    if (stroke) cancelStroke()
    close()
  })

  // 화면에 그릴 상태: 확정된 보드 위에 확정 전 내 편집을 겹친다.
  const view = computed(() => {
    rev.value // 확정 전 편집이 바뀌면 다시 계산
    const state = outbox.layer({ elements: store.elements, order: store.order })
    return { elements: state.elements, list: state.order.map(id => state.elements[id]) }
  })

  const nameOf = who => names.value.get(who) ?? '참여자'
  const cursors = computed(() => {
    presenceRev.value
    return presence.cursors().map(c => ({ ...c, name: nameOf(c.who), color: colorFor(c.who) }))
  })
  const strokes = computed(() => {
    presenceRev.value
    return presence.strokes().map(s => ({ ...s, color: colorFor(s.who) }))
  })

  function commit(op, opId) {
    const resolved = op.kind === 'create' ? op : { ...op, id: outbox.resolveId(op.id) }
    outbox.push(resolved, opId)
    bump()
  }

  function startStroke() {
    stroke = createStrokeSender({ send: body => socket.sendPreview(body), strokeId: newOpId() })
    return stroke.strokeId
  }

  function cancelStroke() {
    stroke?.cancel()
    stroke = null
  }

  return {
    view,
    commit,
    resolveId: id => outbox.resolveId(id),
    status,
    notice,
    unsavedText,
    canEditVersioned(id) {
      // 겹쳐 그린 수정의 버전은 아직 서버에서 확정하지 않았다.
      if (!outbox.hasPendingUpdate(id)) return true
      showNotice('이 요소를 저장하고 있어요. 잠시 후 다시 시도해 주세요.')
      return false
    },
    canUndoRedo() {
      if (!outbox.hasPendingDelete) return true
      showNotice('삭제를 확인하고 있어요. 잠시 후 다시 시도해 주세요.')
      return false
    },
    cursors,
    strokes,
    moveCursor(p) {
      cursor = [Math.round(p.x), Math.round(p.y)]
    },
    startStroke,
    strokePoint: p => stroke?.add(p),
    // 펜을 떼면 남은 미리보기를 보내고, 같은 키로 확정 획을 만든다. 받는 쪽은 그 이벤트로 임시 선을 지운다.
    endStroke(element) {
      if (!stroke) return
      stroke.flush()
      commit({ kind: 'create', element }, stroke.strokeId)
      stroke = null
    },
    cancelStroke,
  }
}
