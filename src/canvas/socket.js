// 회의 캔버스 실시간 연결 (back docs/canvas.md "실시간 연동").
// 채팅과 같은 /ws에 STOMP로 붙고, CONNECT에 Authorization 헤더를 보낸다.
//
//   SUBSCRIBE /topic/meeting/{id}          채팅과 확정 편집의 공통 이벤트 → onEvent
//   SUBSCRIBE /topic/meeting/{id}/preview  커서와 펜 미리보기 → onPreview
//   SUBSCRIBE /user/queue/canvas-ack       내 편집의 성공, 실패 응답 → onAck
//   SUBSCRIBE /user/queue/errors           본문 오류와 미리보기 오류 → onError
//   SEND      /app/meeting/{id}/element    확정 편집
//   SEND      /app/meeting/{id}/preview    커서와 펜 미리보기
import { Client } from '@stomp/stompjs'
import { apiUrl } from '../http.js'

export function openMeetingSocket({ token, meetingId, onConnect, onClose, onEvent, onPreview, onAck, onError }) {
  const url = new URL(apiUrl('/ws'), location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const topic = '/topic/meeting/' + meetingId
  const json = handler => frame => handler(JSON.parse(frame.body))
  const client = new Client({
    brokerURL: url.href,
    connectHeaders: { Authorization: 'Bearer ' + token },
    connectionTimeout: 8000,
    reconnectDelay: 3000,
    // 접속 상태(back docs/workspace-presence.md): 네트워크가 끊겨도 서버가 알아차리도록 하트비트를 주고받는다.
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect() {
      // 응답 채널을 먼저 구독해야 다시 보낸 편집의 응답을 놓치지 않는다.
      client.subscribe('/user/queue/errors', json(onError))
      client.subscribe('/user/queue/canvas-ack', json(onAck))
      client.subscribe(topic + '/preview', json(onPreview))
      client.subscribe(topic, json(onEvent))
      onConnect()
    },
    onWebSocketClose: onClose,
    onStompError(frame) {
      onError({ code: 'SOCKET_ERROR', message: frame.headers.message || '실시간 연결을 확인해 주세요.' })
    },
  })
  client.activate()

  const publish = (path, body) => {
    if (!client.connected) return false
    client.publish({
      destination: '/app/meeting/' + meetingId + path,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return true
  }
  return {
    sendEdit: body => publish('/element', body),
    sendPreview: body => publish('/preview', body),
    close: () => client.deactivate({ force: true }),
  }
}
