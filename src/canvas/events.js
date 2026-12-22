// 서버 형식 → 화면 형식 변환. 복기(replay)와 실시간 동기화(sync)가 같이 쓴다.
//
// 회의 이벤트: { seq, type, who, el, payload, at } (12.17 합의, back docs/meeting-events.md)
//   ELEMENT_CREATE payload { type: 'MEMO', version, data: { ... } }
//   ELEMENT_UPDATE payload { data: { 바뀐 속성만 }, version, before }  ← 화면은 data만 적용
//   ELEMENT_DELETE payload { before }
//   CHAT           payload { messageId, content }  ← 보드를 바꾸지 않음
// 캔버스 요소: { elementId, type: 'MEMO', data: { ... }, version } (back docs/canvas.md)

export class EventError extends Error {
  constructor(code, message, detail = {}) {
    super(message)
    this.code = code
    Object.assign(this, detail)
  }
}

// API 요소 종류 → 화면 요소 종류. NOTE는 예전 회의 테스트 데이터 이름이다 (docs/canvas.md).
const TYPE_NAMES = { MEMO: 'memo', NOTE: 'memo', TEXT: 'text', TABLE: 'table', RECT: 'rect', ELLIPSE: 'ellipse', DIAMOND: 'diamond', ARROW: 'arrow', STROKE: 'stroke' }

export function screenType(apiType) {
  const type = TYPE_NAMES[String(apiType).toUpperCase()]
  if (!type) throw new EventError('UNKNOWN_EVENT', `알 수 없는 요소 종류 ${apiType}`)
  return type
}

export const isCanvasEvent = e => e.type !== 'CHAT'

// 현재 상태 조회의 요소 하나를 create op에 넣을 요소로 바꾼다. 화면 ID는 문자열로 맞춘다.
export function elementFromApi({ elementId, type, data, version = 0 }) {
  return { ...data, id: String(elementId), type: screenType(type), version }
}

// 이벤트 하나를 캔버스 op로 바꾼다. 채팅은 보드를 바꾸지 않으므로 null.
export function toOp(event) {
  const id = String(event.el)
  switch (event.type) {
    case 'CHAT':
      return null
    case 'ELEMENT_CREATE': {
      let type
      try {
        type = screenType(event.payload?.type)
      } catch (e) {
        e.seq = event.seq
        throw e
      }
      return { kind: 'create', element: { ...event.payload.data, id, type } }
    }
    case 'ELEMENT_UPDATE':
      return { kind: 'update', id, changes: event.payload?.data ?? {} }
    case 'ELEMENT_DELETE':
      return { kind: 'delete', id }
    default:
      throw new EventError('UNKNOWN_EVENT', `알 수 없는 이벤트 ${event.type}`, { seq: event.seq })
  }
}
