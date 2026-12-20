// 회의 이벤트로 과거 시점의 보드를 다시 만든다 (WBS 3.8, F-015).
//
// 이벤트 모양과 서버 형식 변환은 canvas/events.js에 있다 (실시간 동기화와 같이 씀).
// 복원 방식은 12.17 결정대로 빈 캔버스부터 순서대로 적용한다. 과거 조회는 새 이벤트를 만들지 않는다.
import { applyOp } from '../canvas/ops.js'
import { EventError, isCanvasEvent, toOp } from '../canvas/events.js'

export { isCanvasEvent, toOp }
export const ReplayError = EventError

const sameEvent = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// 받은 이벤트를 순번대로 정리하고 검사한다.
// - 다른 회의의 이벤트(meetingId가 붙어 있고 다르면): OTHER_MEETING
// - 같은 순번이 두 번: 내용이 같으면 하나만 남긴다 (재구독, 재조회에서 흔함). 다르면 DUPLICATE
// - 1부터 이어지지 않으면: MISSING (missing에 빠진 순번 목록)
export function checkEvents(events, { meetingId } = {}) {
  const bySeq = new Map()
  for (const e of events) {
    if (!Number.isInteger(e?.seq) || e.seq < 1) {
      throw new ReplayError('BAD_SEQ', `순번이 올바르지 않습니다 (${JSON.stringify(e?.seq)})`)
    }
    if (meetingId != null && e.meetingId != null && e.meetingId !== meetingId) {
      throw new ReplayError('OTHER_MEETING', `다른 회의(${e.meetingId})의 이벤트가 섞였습니다`, { seq: e.seq })
    }
    const prev = bySeq.get(e.seq)
    if (prev && !sameEvent(prev, e)) {
      throw new ReplayError('DUPLICATE', `순번 ${e.seq}에 서로 다른 이벤트가 있습니다`, { seq: e.seq })
    }
    bySeq.set(e.seq, e)
  }
  const sorted = [...bySeq.values()].sort((a, b) => a.seq - b.seq)
  const last = sorted.at(-1)?.seq ?? 0
  if (sorted.length !== last) {
    const missing = []
    for (let s = 1; s <= last; s++) if (!bySeq.has(s)) missing.push(s)
    throw new ReplayError('MISSING', `순번 ${missing.join(', ')}이(가) 빠졌습니다`, { missing })
  }
  return sorted
}

// seq 시점까지 적용한 보드. 0이면 빈 보드. events는 checkEvents를 거친 배열이다.
// 반환: { elements: { id: 요소 }, order: [id, ...], list: [요소, ...] }
export function boardAt(events, seq) {
  const state = { elements: {}, order: [] }
  for (const e of events) {
    if (e.seq > seq) break
    const op = toOp(e)
    if (!op) continue
    try {
      applyOp(state, op)
    } catch (cause) {
      throw new ReplayError('BROKEN', `순번 ${e.seq}을(를) 적용할 수 없습니다: ${cause.message}`, { seq: e.seq })
    }
  }
  return { ...state, list: state.order.map(id => state.elements[id]) }
}

// --- 넘기는 단위 (12.17 임시 결정: 이벤트, 캔버스 변경, 구간 토글 3개. 슬라이더는 이벤트 단위) ---

export const GAP_MINUTES = 3 // 앞 이벤트와 3분 이상 벌어지면 새 구간

export const UNITS = {
  event: { label: '이벤트', tip: '이벤트 하나씩 이동', name: '이벤트' },
  canvas: { label: '캔버스 변경', tip: '캔버스 변경만 골라 이동 (사이 채팅은 건너뜀)', name: '변경' },
  segment: { label: '구간', tip: `${GAP_MINUTES}분 이상 공백으로 나눈 구간 단위 이동`, name: '구간' },
}

// 구간마다 [첫 순번, 끝 순번]
export function segments(events) {
  const list = []
  events.forEach((e, i) => {
    const gap = i ? (Date.parse(e.at) - Date.parse(events[i - 1].at)) / 60000 : Infinity
    if (gap < GAP_MINUTES) list.at(-1)[1] = e.seq
    else list.push([e.seq, e.seq])
  })
  return list
}

// 이전/다음 버튼이 멈추는 순번들
export function stops(events, unit) {
  if (unit === 'canvas') return events.filter(isCanvasEvent).map(e => e.seq)
  if (unit === 'segment') return segments(events).map(s => s[1])
  return events.map(e => e.seq)
}

// 지금 위치에서 한 단위 앞(dir 1) 또는 뒤(dir -1)로 갈 순번. 더 갈 곳이 없으면 끝(마지막 순번 또는 0)
export function step(events, unit, pos, dir) {
  const list = stops(events, unit)
  if (dir > 0) return list.find(s => s > pos) ?? (events.at(-1)?.seq ?? 0)
  return list.findLast(s => s < pos) ?? 0
}

// 타임라인 글자: 이벤트 단위는 "3/10", 나머지는 "변경 2/5"처럼 몇 번째 멈춤인지
export function position(events, unit, pos) {
  const total = events.length
  if (unit === 'event') return `${pos}/${total}`
  const list = stops(events, unit)
  let n = list.filter(s => s <= pos).length
  if (unit === 'segment' && pos && !list.includes(pos)) n += 1 // 구간 한가운데면 그 구간으로 센다
  return `${UNITS[unit].name} ${n}/${list.length}`
}
