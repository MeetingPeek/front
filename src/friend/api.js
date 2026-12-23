// 친구 API 호출은 이 파일에만 모읍니다. 경로와 응답은 back docs/friend.md 기준입니다.
// 모든 요청에 로그인 토큰이 필요합니다. 현재 사용자는 서버가 토큰에서 확인합니다.
import { request } from '../http.js'
import { withDisplayNickname } from '../app/nickname.js'

// 수락된 친구: [{ userId, loginId, nickname, online, lastSeenAt }] (닉네임, 사용자 번호 순)
// lastSeenAt은 접속 중이거나 기록이 없으면 null입니다.
export async function friends(token) {
  return (await request('/api/friend', { token })).map(withDisplayNickname)
}

// 내가 받은 대기 요청: [{ requesterUserId, loginId, nickname, createdAt }] (최신순)
export async function receivedRequests(token) {
  return (await request('/api/friend/request', { token })).map(withDisplayNickname)
}

// 로그인 아이디로 친구 신청: 201 { requesterUserId, receiverUserId, status: 'PENDING' }
export function sendRequest(token, loginId) {
  return request('/api/friend/request', { method: 'POST', token, body: { loginId } })
}

// 워크스페이스 멤버에게 사용자 번호로 친구 신청: 201 { requesterUserId, receiverUserId, status: 'PENDING' }
export function sendRequestToUser(token, userId) {
  return request('/api/friend/request/user', { method: 'POST', token, body: { userId } })
}

// 내가 보낸 대기 요청: [{ receiverUserId, createdAt }] (최신순). 수락·거절된 요청은 빠진다.
export function sentRequests(token) {
  return request('/api/friend/request/sent', { token })
}

// 받은 요청 수락(true) 또는 거절(false): { status: 'ACCEPTED' | 'REJECTED' }
export function respond(token, requesterUserId, accept) {
  return request(`/api/friend/request/${requesterUserId}`, { method: 'POST', token, body: { accept } })
}

export function removeFriend(token, userId) {
  return request(`/api/friend/${userId}`, { method: 'DELETE', token })
}
