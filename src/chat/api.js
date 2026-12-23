import { request } from '../http.js'
import { withDisplayNickname } from '../app/nickname.js'

const root = '/api/chatroom'
const invitePath = token => root + '/invite/' + encodeURIComponent(token)

export const listRooms = token => request(root, { token })
export const readWorkspaceActivity = (token, roomId, activityId) =>
  request(root + '/' + roomId + '/activity/read', { token, method: 'POST', body: { activityId } })
export const createRoom = (token, name) => request(root, { token, method: 'POST', body: { name } })
export const listMembers = async (token, roomId) =>
  (await request(root + '/' + roomId + '/member', { token })).map(withDisplayNickname)
export const deleteRoom = (token, roomId) => request(root + '/' + roomId, { token, method: 'DELETE' })
export function leaveRoom(token, roomId, successorId) {
  const query = successorId == null ? '' : '?' + new URLSearchParams({ successorId })
  return request(root + '/' + roomId + '/member/me' + query, { token, method: 'DELETE' })
}
export const listDirectChats = token => request('/api/direct-chat', { token })
export const openDirectChat = (token, friendId) => request('/api/direct-chat/' + friendId, { token, method: 'POST' })
// 그 메시지까지 읽음: { chatroomId, messageId, unreadCount } (back docs/direct-chat.md)
export const readDirectChat = (token, chatroomId, messageId) =>
  request('/api/direct-chat/' + chatroomId + '/read', { token, method: 'POST', body: { messageId } })

export function history(token, roomId, before) {
  const query = before == null ? '' : '?before=' + before
  return request(root + '/' + roomId + '/chat' + query, { token })
}

// 초대 경로와 응답은 back docs/chatroom-invites.md 기준입니다.
// 링크 초대: 201 { chatroomId, inviteToken, expiresAt }
export const issueInvite = (token, roomId) => request(root + '/' + roomId + '/invite', { token, method: 'POST' })
// 수락된 친구를 바로 초대합니다. 응답 형식은 링크 초대와 같습니다.
export const inviteUser = (token, roomId, userId) => request(root + '/' + roomId + '/invite/user', {
  token,
  method: 'POST',
  body: { userId },
})
// 방 멤버가 보는 이 방의 미만료 PENDING 직접 초대: [{ receiverUserId, requesterUserId, expiresAt }]
// (Codex에 요청한 계약. back에 아직 없으면 404라서 호출하는 쪽이 조용히 넘깁니다.)
export const pendingInvites = (token, roomId) => request(root + '/' + roomId + '/invites/pending', { token })
// 내가 받은 미만료 직접 초대: [{ chatroomId, name, requesterUserId, nickname, inviteToken, expiresAt }] (최신순)
export const receivedInvites = async token => (await request(root + '/invites/received', { token })).map(withDisplayNickname)
export const previewInvite = (token, inviteToken) => request(invitePath(inviteToken), { token })
// 200 { chatroomId, decision, member } 거절하면 member는 null입니다.
export const respondInvite = (token, inviteToken, accept) => request(invitePath(inviteToken), {
  token,
  method: 'POST',
  body: { decision: accept ? 'ACCEPT' : 'REJECT' },
})
export const acceptInvite = (token, inviteToken) => respondInvite(token, inviteToken, true)
