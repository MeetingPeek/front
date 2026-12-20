// 저장하지 않는 실시간 표시: 다른 참여자의 커서와 그리는 중인 펜 (back docs/canvas.md "실시간 연동").
//
// 받는 것 /topic/meeting/{id}/preview, 서버가 who를 붙인다:
//   { who, type: 'CURSOR', points: [[x, y]] }
//   { who, type: 'STROKE_PREVIEW', strokeId, chunk, points: [[x, y], ...] }  캔버스 절대 좌표, 한 묶음 최대 64점
//   { who, type: 'STROKE_CANCEL', strokeId }
// 임시 선은 같은 사람의 확정 이벤트(payload.clientOperationId === strokeId)가 오거나, 취소되거나, 오래 소식이 없으면 지운다.

export const CURSOR_TTL = 5000
export const STROKE_TTL = 10000
export const CHUNK_SIZE = 64

export function createPresence({ me, now = () => Date.now() }) {
  const cursors = new Map() // who → { who, x, y, at }
  const strokes = new Map() // `${who}:${strokeId}` → { who, strokeId, chunks: Map(chunk → points), at }

  function handle(live) {
    if (!live || live.who === me) return false
    const at = now()
    const last = live.points?.at?.(-1)
    if (last) cursors.set(live.who, { who: live.who, x: last[0], y: last[1], at })
    const key = `${live.who}:${live.strokeId}`
    if (live.type === 'STROKE_PREVIEW') {
      const stroke = strokes.get(key) ?? { who: live.who, strokeId: live.strokeId, chunks: new Map(), at }
      stroke.chunks.set(live.chunk, live.points)
      stroke.at = at
      strokes.set(key, stroke)
    } else if (live.type === 'STROKE_CANCEL') {
      strokes.delete(key)
    }
    return true
  }

  // 확정된 회의 이벤트. 펜 획이 저장되면 같은 키의 임시 선을 지운다.
  function confirmed(event) {
    const opId = event?.payload?.clientOperationId
    return event?.type === 'ELEMENT_CREATE' && opId != null && strokes.delete(`${event.who}:${opId}`)
  }

  function prune() {
    const at = now()
    let changed = false
    for (const [who, c] of cursors) if (at - c.at > CURSOR_TTL) changed = cursors.delete(who) || changed
    for (const [key, s] of strokes) if (at - s.at > STROKE_TTL) changed = strokes.delete(key) || changed
    return changed
  }

  return {
    handle,
    confirmed,
    prune,
    clear() {
      cursors.clear()
      strokes.clear()
    },
    cursors: () => [...cursors.values()],
    // 묶음 순서대로 이은 점들. 중간 묶음이 늦게 와도 순서는 chunk 번호로 맞춘다.
    strokes: () => [...strokes.entries()].map(([key, s]) => ({
      key,
      who: s.who,
      points: [...s.chunks.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, points]) => points),
    })),
  }
}

// 내가 그리는 펜을 묶음으로 보낸다. flush는 밖에서 일정 간격으로 부르고, 64점이 차면 바로 보낸다.
export function createStrokeSender({ send, strokeId }) {
  let chunk = 0
  let buffer = []
  function flush() {
    if (!buffer.length) return
    send({ type: 'STROKE_PREVIEW', strokeId, chunk: chunk++, points: buffer })
    buffer = []
  }
  return {
    strokeId,
    add(point) {
      buffer.push(point)
      if (buffer.length >= CHUNK_SIZE) flush()
    },
    flush,
    cancel: () => send({ type: 'STROKE_CANCEL', strokeId }),
  }
}
