// 저장하지 않는 실시간 표시: 다른 참여자의 커서와 그리는 중인 펜 (back docs/canvas.md "실시간 연동").
//
// 받는 것 /topic/meeting/{id}/preview, 서버가 who를 붙인다:
//   { who, type: 'CURSOR', points: [[x, y]] }
//   { who, type: 'STROKE_PREVIEW', strokeId, chunk, points: [[x, y], ...] }  캔버스 절대 좌표, 한 묶음 최대 64점
//   { who, type: 'STROKE_CANCEL', strokeId }
//   { who, type: 'JOIN' } / { who, type: 'LEAVE' }    서버가 보내는 회의 입장·퇴장 (여러 탭은 한 명으로 센다)
// 임시 선은 같은 사람의 확정 이벤트(payload.clientOperationId === strokeId)가 오거나, 취소되거나, 오래 소식이 없으면 지운다.
// 회의를 나가면(LEAVE) 그 사람의 커서와 임시 선을 바로 지운다.

export const CURSOR_TTL = 5000
export const STROKE_TTL = 10000
export const CHUNK_SIZE = 64

export function createPresence({ me, now = () => Date.now() }) {
  const cursors = new Map() // who → { who, x, y, at }
  const strokes = new Map() // `${who}:${strokeId}` → { who, strokeId, chunks: Map(chunk → points), at }

  function handle(live) {
    if (!live || live.who === me) return false
    if (live.type === 'JOIN') return false
    if (live.type === 'LEAVE') {
      let changed = cursors.delete(live.who)
      for (const [key, s] of strokes) if (s.who === live.who) changed = strokes.delete(key) || changed
      return changed
    }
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

// 회의 접속자 (back docs/canvas.md "회의 접속자").
// 구독한 뒤 목록을 조회하고, 조회하는 동안 받은 JOIN/LEAVE는 모아 두었다가 목록 위에 차례로 적용한다.
// 나는 늘 접속자다(내 JOIN을 받았는지에 기대지 않는다). 다시 연결하면 begin부터 다시 한다.
export function createParticipants({ me }) {
  let ids = new Set(me == null ? [] : [me])
  let pending = null // 조회 중 받은 JOIN/LEAVE

  const apply = live => {
    if (live.type === 'JOIN') ids.add(live.who)
    else if (live.type === 'LEAVE' && live.who !== me) ids.delete(live.who)
  }

  return {
    begin() {
      pending = []
    },
    load(list) {
      ids = new Set(list)
      if (me != null) ids.add(me)
      for (const live of pending ?? []) apply(live)
      pending = null
    },
    // JOIN/LEAVE면 true. 조회 중이면 모아 두고, 아니면 바로 반영한다.
    handle(live) {
      if (live?.type !== 'JOIN' && live?.type !== 'LEAVE') return false
      if (pending) pending.push(live)
      else apply(live)
      return true
    },
    list: () => [...ids].sort((a, b) => a - b),
  }
}
