import { request } from '../http.js'

const collection = roomId => '/api/chatroom/' + roomId + '/meeting'
const resource = (roomId, meetingId) => collection(roomId) + '/' + meetingId

export const listMeetings = (token, roomId) => request(collection(roomId), { token })
export const getMeeting = (token, roomId, meetingId) => request(resource(roomId, meetingId), { token })

export const getMeetingEvents = (token, meetingId, after) =>
  request('/api/meetings/' + meetingId + '/events?' + new URLSearchParams({ after }), { token })

export const createMeeting = (token, roomId, title) => request(collection(roomId), {
  token, method: 'POST', body: { title },
})

export const renameMeeting = (token, roomId, meetingId, title) => request(resource(roomId, meetingId), {
  token, method: 'PATCH', body: { title },
})

export const saveMeetingMinutes = (token, roomId, meetingId, content) =>
  request(resource(roomId, meetingId) + '/minutes', { token, method: 'PUT', body: { content } })

export const deleteMeeting = (token, roomId, meetingId) => request(resource(roomId, meetingId), {
  token, method: 'DELETE',
})
