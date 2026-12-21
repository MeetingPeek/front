// 회의 캔버스와 회의 이벤트 조회. 경로와 응답은 back docs/canvas.md, docs/meeting-events.md 기준이다.
import { request } from '../http.js'

// 현재 보드: { elements: [{ elementId, type, data, version }], lastAppliedSeq }
export function getCanvas(token, meetingId) {
  return request(`/api/meetings/${meetingId}/canvas`, { token })
}

// 지금 회의에 접속한 사람: [{ userId }] (사용자 ID 오름차순)
export function getParticipants(token, meetingId) {
  return request(`/api/meetings/${meetingId}/participants`, { token })
}

// 회의 이벤트 한 페이지: { items: [이벤트], nextAfter, hasMore }
// after는 제외, until은 포함. limit은 1~100 (기본 100).
export function getEvents(token, meetingId, { after = 0, until, limit } = {}) {
  const query = new URLSearchParams({ after: String(after) })
  if (until != null) query.set('until', String(until))
  if (limit != null) query.set('limit', String(limit))
  return request(`/api/meetings/${meetingId}/events?${query}`, { token })
}

// hasMore가 거짓이 될 때까지 이어 받는다. 복기처럼 처음부터 전부 필요할 때 쓴다.
// 특정 시점까지 볼 때는 모든 페이지에 같은 until을 유지한다 (docs/meeting-events.md).
export async function getAllEvents(token, meetingId, { after = 0, until } = {}) {
  const all = []
  let next = after
  for (;;) {
    const page = await getEvents(token, meetingId, { after: next, until })
    all.push(...page.items)
    if (!page.hasMore) return all
    next = page.nextAfter
  }
}
