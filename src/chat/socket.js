import { Client } from '@stomp/stompjs'
import { apiUrl } from '../http.js'

export function openChatSocket({ token, roomId, meetingId, onConnect, onClose, onMessage, onError, onRoomEvent }) {
  const url = new URL(apiUrl('/ws'), location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const meeting = meetingId != null
  const topic = meeting ? '/topic/meetings/' + meetingId + '/events' : '/topic/chatroom/' + roomId
  const sendDestination = '/app/' + (meeting ? 'meetings/' + meetingId : 'chatroom/' + roomId) + '/chat'
  const ack = meeting ? '/user/queue/meeting-chat-ack' : '/user/queue/chat-ack'
  const client = new Client({
    brokerURL: url.href,
    connectHeaders: { Authorization: 'Bearer ' + token },
    connectionTimeout: 8000,
    reconnectDelay: 3000,
    // 접속 상태(back docs/workspace-presence.md): 네트워크가 끊겨도 서버가 알아차리도록 하트비트를 주고받는다.
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect() {
      client.subscribe('/user/queue/errors', frame => onError(JSON.parse(frame.body)))
      client.subscribe(ack, frame => {
        const response = JSON.parse(frame.body)
        if (meeting) {
          if (response.meetingId === meetingId) onMessage(response.event, true, response.clientMessageId)
        } else {
          onMessage(response, true)
        }
      })
      client.subscribe('/user/queue/chatroom-events', frame => onRoomEvent(JSON.parse(frame.body)))
      client.subscribe(topic, frame => onMessage(JSON.parse(frame.body)))
      onConnect()
    },
    onWebSocketClose: onClose,
    onStompError(frame) {
      const details = (frame.headers.message ?? '') + ' ' + frame.body
      const code = details.match(/\b(?:CHAT_[A-Z_]+|FORBIDDEN|NOT_FOUND)\b/)?.[0]
      if (['CHAT_UNAUTHORIZED', 'CHAT_ACCESS_DENIED', 'FORBIDDEN', 'NOT_FOUND'].includes(code)) {
        void client.deactivate({ force: true })
      }
      onError({ code, message: '실시간 채팅 연결을 확인해 주세요.' })
    },
  })
  client.activate()
  return {
    send(body) {
      client.publish({
        destination: sendDestination,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    },
    close: () => client.deactivate({ force: true }),
  }
}
