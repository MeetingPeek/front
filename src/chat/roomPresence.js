// 워크스페이스 멤버의 접속 상태와 지금 들어가 있는 회의 (back docs/workspace-presence.md).
//   - 처음: GET /api/chatroom/{id}/presence → [{ userId, online, meetingId }]
//   - 실시간: /topic/chatroom/{id}/presence → { type: 'PRESENCE_CHANGED', chatroomId, userId, online, meetingId }
//   - 구독한 뒤 목록을 불러오고, 불러오는 동안 받은 변경은 순서대로 다시 반영한다.
import { request } from '../http.js'

export const presenceTopic = roomId => '/topic/chatroom/' + roomId + '/presence'
export const getPresence = (token, roomId) => request('/api/chatroom/' + roomId + '/presence', { token })

export function createRoomPresence({ me } = {}) {
  let state = new Map()
  let buffer = null

  function apply(e) {
    state.set(e.userId, { online: Boolean(e.online), meetingId: e.meetingId ?? null })
  }

  return {
    // 목록을 다시 불러오기 직전에 부른다. 그사이 오는 변경은 모아 뒀다가 목록 위에 반영한다.
    begin() {
      buffer = []
    },
    load(list) {
      state = new Map()
      for (const item of list) apply(item)
      for (const e of buffer ?? []) apply(e)
      buffer = null
    },
    // 다른 방이나 다른 종류의 메시지면 false
    handle(e, roomId) {
      if (e?.type !== 'PRESENCE_CHANGED' || (roomId != null && e.chatroomId !== roomId)) return false
      if (buffer) buffer.push(e)
      else apply(e)
      return true
    },
    // 나는 이 화면을 보고 있으니 늘 접속 중이다. 목록을 아직 못 받았으면 다른 멤버는 오프라인으로 본다.
    of(userId) {
      const known = state.get(userId)
      if (userId === me) return { online: true, meetingId: known?.meetingId ?? null }
      return known ?? { online: false, meetingId: null }
    },
  }
}

// 멤버 목록을 프로토타입 memberList()처럼 나눈다: 방장을 맨 위에, 접속 중과 오프라인으로.
export function splitMembers(members, presenceOf) {
  const order = [...members].sort((a, b) => Number(b.owner) - Number(a.owner))
  const online = order.filter(m => presenceOf(m.userId).online)
  const offline = order.filter(m => !presenceOf(m.userId).online)
  return { online, offline }
}
