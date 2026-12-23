import { request } from '../http.js'

// 사람이 에이전트를 부르고 관리하는 API. 로그인 토큰을 쓴다.
const collection = meetingId => `/api/meetings/${meetingId}/agents`
export const agentTopic = meetingId => `/topic/meetings/${meetingId}/agents`

export const listAgents = (token, meetingId) => request(collection(meetingId), { token })
export const inviteAgent = (token, meetingId, body) => request(collection(meetingId), { token, method: 'POST', body })
export const switchToBrowser = (token, meetingId, inviteId) =>
  request(`${collection(meetingId)}/${inviteId}/switch-to-browser`, { token, method: 'POST' })
export const removeAgent = (token, meetingId, inviteId) =>
  request(`${collection(meetingId)}/${inviteId}`, { token, method: 'DELETE' })

// 에이전트 전용 API. 사람 신분이 섞이지 않게 X-Agent-Token만 보내고 쿠키도 뺀다.
const asAgent = (path, agentToken, options) =>
  request('/api/agent' + path, { ...options, headers: { 'X-Agent-Token': agentToken }, credentials: 'omit' })

export const claimWebAgent = inviteToken => asAgent('/web/claim', inviteToken, { method: 'POST' })
export const getAgentEvents = (sessionToken, after) =>
  asAgent('/events?' + new URLSearchParams({ after, limit: 50 }), sessionToken)
export const sendAgentMessage = (sessionToken, body) => asAgent('/messages', sessionToken, { method: 'POST', body })
export const leaveAgent = sessionToken => asAgent('/leave', sessionToken, { method: 'POST' })
