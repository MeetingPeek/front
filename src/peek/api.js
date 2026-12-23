// 피크(AI) API. 근거와 본 위치는 모두 회의 이벤트 순번(seq)을 쓴다.
import { request, streamRequest } from '../http.js'

const path = (meetingId, name) => `/api/meetings/${meetingId}/${name}`

// 마지막으로 본 순번: { seq }. 본 적이 없으면 0
export const getLastRead = (token, meetingId) => request(path(meetingId, 'last-read'), { token })
export const saveLastRead = (token, meetingId, seq) =>
  request(path(meetingId, 'last-read'), { token, method: 'PUT', body: { seq } })

// afterSeq 다음 이벤트부터 요약한다. 0이면 처음부터.
// headline: { headline } 한 줄 결론(없을 수 있음), item: { category, summary, sources: [{ seq, messageId, kind, time, label }] }, done: { untilSeq, empty, message }
export const streamCatchUp = (token, meetingId, { afterSeq, signal }) =>
  streamRequest(path(meetingId, 'catch-up'), { token, body: { afterSeq }, signal })

export const getMeetingSummary = (token, meetingId) =>
  request(path(meetingId, 'summary'), { method: 'POST', token })

// 회의 질문 답변. elementId가 있으면 그 보드 요소가 바뀐 이유를 찾는다.
// 응답: { answer, status: ANSWERED | NOT_FOUND | HISTORY_ONLY | EMPTY, untilSeq, limited, sources: [{ seq, messageId, kind, time, actor, label }] }
export const askMeeting = (token, meetingId, { question, elementId = null, signal }) =>
  request(path(meetingId, 'ask'), { method: 'POST', token, body: { question, elementId }, signal })

// 보드에 정리: 지금 점선 초안과 말(instruction)을 보내 다음 초안을 받는다. 서버는 보드를 바꾸지 않는다(ai docs/board-plan.md).
// 응답: { action: UPDATE_DRAFT | APPROVE | CANCEL | UNDO_LAST_COMMIT | CLARIFY, reply, layout, placement, drafts, arrows, sources }
export const planBoard = (token, meetingId, { instruction = '', currentDrafts = [], currentArrows = [], hasRecentCommit = false, signal }) =>
  request(path(meetingId, 'board-plan'), {
    method: 'POST', token, body: { instruction, currentDrafts, currentArrows, hasRecentCommit }, signal,
  })

// 규칙으로 고르기 애매한 입력을 어느 기능으로 보낼지 묻는다(ai docs/peek-route.md). 응답: { target }
export const routePeekInput = (token, meetingId, { text, hasDrafts = false, hasRecentCommit = false, view = 'home', signal }) =>
  request(path(meetingId, 'peek-route'), { method: 'POST', token, body: { text, hasDrafts, hasRecentCommit, view }, signal })
