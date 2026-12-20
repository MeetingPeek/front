// 회의 보드를 서버와 맞추는 규칙 (F-011 실시간 반영의 받는 쪽, F-019 재접속 복구).
// back docs/canvas.md "후속 실시간 연동 설계안"과 docs/meeting-events.md를 따른다.
//
//   1. 회의 채널을 먼저 구독하고, 현재 보드를 조회하는 동안 온 이벤트는 모아 둔다.
//   2. 현재 보드를 스토어에 채우고, 조회 응답의 lastAppliedSeq를 기준으로 삼는다.
//   3. 기준 이하 순번은 이미 반영된 것이라 버린다. 기준+1부터 차례로 적용한다. 채팅도 순번을 전진시킨다.
//   4. 중간 순번이 비면 기준 이후 이벤트를 조회해 채운다. 그래도 비면 보드를 처음부터 다시 불러온다.
//   5. 적용할 수 없는 이벤트(없는 요소 수정 등)를 만나면 화면이 서버와 어긋난 것이라 다시 불러온다.
//
// 네트워크와 소켓은 밖에서 넣는다. 그래서 서버 없이 테스트할 수 있다.
//   loadCanvas()      → { elements, lastAppliedSeq }   (api.getCanvas)
//   loadEvents(after) → { items, nextAfter, hasMore }  (api.getEvents)
//   store             → apply(op), reset()              (canvas/store.js)
//   onEvent(event)    → 이벤트 하나를 적용한 뒤 (선택). 내 편집 정리, 임시 선 지우기, 덮어쓰기 안내에 쓴다.
import { elementFromApi, toOp } from './events.js'

export function createCanvasSync({ store, loadCanvas, loadEvents, onError = () => {}, onEvent = () => {} }) {
  let lastSeq = null // 마지막으로 적용한 순번. null이면 아직 보드를 불러오는 중
  let status = 'idle' // idle | loading | live | stopped
  const pending = new Map() // 아직 적용하지 못한 이벤트 (순번 → 이벤트)
  let catching = null // 진행 중인 누락분 조회
  let generation = 0 // 다시 불러오거나 멈추면 늘린다. 이전 요청의 늦은 응답을 버리기 위해서다.

  async function start() {
    const gen = ++generation
    status = 'loading'
    lastSeq = null
    catching = null
    const snapshot = await loadCanvas()
    if (gen !== generation) return
    store.reset()
    for (const el of snapshot.elements) store.apply({ kind: 'create', element: elementFromApi(el) })
    lastSeq = snapshot.lastAppliedSeq
    status = 'live'
    await drain()
  }

  // 소켓으로 받은 이벤트 하나. 순서가 섞여 와도 되고, 같은 이벤트가 두 번 와도 된다.
  function receive(event) {
    if (status === 'stopped' || !Number.isInteger(event?.seq) || event.seq < 1) return Promise.resolve()
    if (lastSeq !== null && event.seq <= lastSeq) return Promise.resolve()
    pending.set(event.seq, event)
    return lastSeq === null ? Promise.resolve() : drain()
  }

  // 이어지는 순번을 모두 적용한다. 빈 순번이 남으면 누락분을 조회한다.
  async function drain() {
    applyReady()
    if (pending.size && !catching) await catchUp()
  }

  function applyReady() {
    for (const seq of pending.keys()) if (seq <= lastSeq) pending.delete(seq)
    while (pending.has(lastSeq + 1)) {
      const event = pending.get(lastSeq + 1)
      pending.delete(lastSeq + 1)
      const op = toOp(event)
      if (op) store.apply(op)
      lastSeq = event.seq
      try {
        onEvent(event)
      } catch (error) {
        // 화면 쪽 후처리 실패가 동기화를 멈추게 하지 않는다.
        console.error(error)
      }
    }
  }

  // 재접속 직후나 순번이 빌 때 부른다. 기준 이후를 끝까지 받아 적용한다.
  function catchUp() {
    if (catching) return catching
    if (lastSeq === null) return Promise.resolve()
    const gen = generation
    catching = (async () => {
      for (;;) {
        const page = await loadEvents(lastSeq)
        if (gen !== generation) return
        for (const e of page.items) if (e.seq > lastSeq) pending.set(e.seq, e)
        applyReady()
        if (!page.hasMore) break
      }
      // 서버가 다 줬는데도 비어 있으면 받은 이벤트가 이상한 것이다. 처음부터 다시 맞춘다.
      if (pending.size) throw new SyncGapError([...pending.keys()].sort((a, b) => a - b))
    })()
      .catch(error => recover(gen, error))
      .finally(() => {
        if (gen === generation) catching = null
      })
    return catching
  }

  async function recover(gen, error) {
    if (gen !== generation) return
    onError(error)
    pending.clear()
    // 다시 불러오기도 실패하면(네트워크 등) 알리고 멈춘다. 같은 실패로 계속 다시 시도하지 않는다.
    try {
      await start()
    } catch (again) {
      status = 'idle'
      onError(again)
    }
  }

  // 적용 중 오류는 store.apply에서 나온다. 바깥에서 잡을 수 있게 receive를 감싼다.
  async function safeReceive(event) {
    const gen = generation
    try {
      await receive(event)
    } catch (error) {
      await recover(gen, error)
    }
  }

  async function safeStart() {
    const gen = generation + 1
    try {
      await start()
    } catch (error) {
      if (gen === generation) {
        status = 'idle'
        onError(error)
      }
      throw error
    }
  }

  function stop() {
    generation += 1
    status = 'stopped'
    pending.clear()
    catching = null
  }

  return {
    start: safeStart,
    receive: safeReceive,
    // 소켓이 다시 연결되면 부른다 (F-019).
    reconnect: () => (lastSeq === null ? safeStart() : catchUp()),
    stop,
    get lastSeq() {
      return lastSeq
    },
    get status() {
      return status
    },
    get pendingCount() {
      return pending.size
    },
  }
}

export class SyncGapError extends Error {
  constructor(missingAfter) {
    super(`받지 못한 순번이 있습니다 (${missingAfter.join(', ')} 앞)`)
    this.code = 'SYNC_GAP'
    this.waiting = missingAfter
  }
}
