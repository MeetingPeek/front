import { Client } from '@stomp/stompjs'
import { apiUrl } from '../http.js'

export function openChatSocket({ token, roomId, onConnect, onClose, onMessage, onError, onRoomEvent }) {
  const url = new URL(apiUrl('/ws'), location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const topic = '/topic/chatroom/' + roomId
  const client = new Client({
    brokerURL: url.href,
    connectHeaders: { Authorization: 'Bearer ' + token },
    connectionTimeout: 8000,
    reconnectDelay: 3000,
    onConnect() {
      client.subscribe('/user/queue/errors', frame => onError(JSON.parse(frame.body)))
      client.subscribe('/user/queue/chat-ack', frame => onMessage(JSON.parse(frame.body), true))
      client.subscribe('/user/queue/chatroom-events', frame => onRoomEvent(JSON.parse(frame.body)))
      client.subscribe(topic, frame => onMessage(JSON.parse(frame.body)))
      onConnect()
    },
    onWebSocketClose: onClose,
    onStompError(frame) {
      const details = (frame.headers.message ?? '') + ' ' + frame.body
      const code = details.match(/CHAT_[A-Z_]+/)?.[0]
      if (code === 'CHAT_UNAUTHORIZED' || code === 'CHAT_ACCESS_DENIED') {
        void client.deactivate({ force: true })
      }
      onError({ code, message: '실시간 채팅 연결을 확인해 주세요.' })
    },
  })
  client.activate()
  return {
    send(body) {
      client.publish({
        destination: '/app/chatroom/' + roomId + '/chat',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    },
    close: () => client.deactivate({ force: true }),
  }
}
