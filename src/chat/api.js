import { request } from '../http.js'

const root = '/api/chatroom'
const invitePath = token => root + '/invite/' + encodeURIComponent(token)

export const listRooms = token => request(root, { token })
export const createRoom = (token, name) => request(root, { token, method: 'POST', body: { name } })
export const listMembers = (token, roomId) => request(root + '/' + roomId + '/member', { token })

export function history(token, roomId, before) {
  const query = before == null ? '' : '?before=' + before
  return request(root + '/' + roomId + '/chat' + query, { token })
}

export const issueInvite = (token, roomId) => request(root + '/' + roomId + '/invite', { token, method: 'POST' })
export const previewInvite = (token, inviteToken) => request(invitePath(inviteToken), { token })
export const acceptInvite = (token, inviteToken) => request(invitePath(inviteToken), {
  token,
  method: 'POST',
  body: { decision: 'ACCEPT' },
})
