// 내가 보낸 캔버스 편집을 서버가 확정할 때까지 들고 있는 곳 (F-011 보내는 쪽).
// back docs/canvas.md "실시간 연동"을 따른다.
//
//   - 스토어에는 서버가 확정한 상태만 들어간다(sync.js). 아직 확정 전인 내 편집은 여기 두고 화면에만 겹쳐 그린다.
//   - 편집마다 clientOperationId를 붙여 보낸다. 연결이 끊겼다 돌아오면 확인받지 못한 편집을 같은 키와 같은 본문으로 다시 보낸다.
//   - 새로 만든 요소는 서버 ID가 생기기 전까지 임시 ID로 그린다. 그 요소의 수정과 삭제는 생성 확인을 받은 뒤 서버 ID로 보낸다.
//   - 확인 응답(ack)의 순번까지 스토어에 반영되면 겹쳐 그리기를 멈춘다. 실패하면 바로 빼서 화면이 서버 상태로 돌아간다.
//
// 본문 수정·삭제 op에는 편집을 시작할 때 확인한 baseVersion을 함께 담는다.
import { applyOp } from './ops.js'
import { LINKS, mapLinks } from './links.js'

const API_TYPE = { memo: 'MEMO', text: 'TEXT', table: 'TABLE', rect: 'RECT', ellipse: 'ELLIPSE', diamond: 'DIAMOND', arrow: 'ARROW', stroke: 'STROKE' }
const isServerId = id => /^\d+$/.test(String(id))

export function createOutbox({ send, newOpId }) {
  const entries = [] // { opId, op, body, seq, tempId } 보낸 순서대로
  const realIds = new Map() // 임시 ID → 서버 ID
  let connected = false

  const resolveId = id => realIds.get(id) ?? id

  // 붙은 도형이 아직 생성 확인을 받지 못했으면 기다린다. 생성에 실패해 없어졌으면 연결 없이 보낸다.
  const waiting = id => !isServerId(resolveId(id)) && entries.some(e => e.tempId === String(id))
  const waitsForLink = props => LINKS.some(k => props[k] && waiting(props[k].elementId))
  const wireLinks = props => mapLinks(props, id => (isServerId(resolveId(id)) ? Number(resolveId(id)) : null))
  const localLinks = props => mapLinks(props, resolveId)

  // 서버에 보낼 본문. 한 번 만들면 다시 보낼 때도 같은 본문을 쓴다.
  function bodyFor(entry) {
    const { op, opId } = entry
    if (op.kind === 'create') {
      const { id, type, version, ...props } = op.element
      if (waitsForLink(props)) return null
      const data = wireLinks(props)
      for (const k of LINKS) if (data[k] === null) delete data[k]
      if (!data.z) delete data.z // 기본값은 보내지 않는다
      const body = { type: 'ELEMENT_CREATE', clientOperationId: opId, elementType: API_TYPE[type], data }
      // 되살린 요소의 출처. 원본이 서버 번호를 받지 못했으면 출처 없이 만든다.
      const source = op.restoredFrom && resolveId(op.restoredFrom.elementId)
      if (isServerId(source)) body.restoredFrom = { ...op.restoredFrom, elementId: Number(source) }
      return body
    }
    const id = resolveId(op.id)
    if (!isServerId(id)) return null // 아직 생성 확인을 받지 못한 요소
    const elementId = Number(id)
    const body = { clientOperationId: opId, elementId }
    if (op.baseVersion != null) body.baseVersion = op.baseVersion
    if (op.kind === 'update') {
      if (waitsForLink(op.changes)) return null
      return { ...body, type: 'ELEMENT_UPDATE', data: wireLinks(op.changes) }
    }
    if (op.undoCreate) body.undoCreate = true
    return { ...body, type: 'ELEMENT_DELETE' }
  }

  function flush() {
    if (!connected) return
    const held = new Set() // 앞선 편집이 기다리는 요소. 뒤 편집이 먼저 가서 순서가 바뀌지 않게 같이 기다린다.
    let deletingArrow = false
    for (const entry of entries) {
      if (entry.seq != null) continue
      const { op } = entry
      const target = resolveId(entry.tempId ?? entry.op.id)
      // 같이 고른 화살표의 삭제가 확정된 뒤 도형을 지운다. 먼저 연결을 끊으면 화살표 버전이 바뀐다.
      if (op.kind === 'delete' && !op.deletesArrow && deletingArrow) {
        held.add(target)
        continue
      }
      if (op.deletesArrow) deletingArrow = true
      if (held.has(target)) continue
      entry.body ??= bodyFor(entry)
      if (!entry.body) held.add(target)
      else if (!entry.sent) {
        entry.sent = true
        send(entry.body)
      }
    }
  }

  // 편집 하나를 보낸다. 펜 획은 미리보기와 같은 키를 쓰도록 opId를 넘긴다.
  function push(op, opId = newOpId()) {
    const entry = { opId, op, body: null, sent: false, seq: null }
    if (op.kind === 'create') entry.tempId = String(op.element.id)
    entries.push(entry)
    flush()
    return opId
  }

  // 확인 응답 { clientOperationId, event, error }. 실패하면 그 편집(생성이면 딸린 편집까지)을 빼고 돌려준다.
  function ack({ clientOperationId, event, error }) {
    const index = entries.findIndex(e => e.opId === clientOperationId)
    if (index < 0) return null
    const entry = entries[index]
    if (error || !event) {
      const dropped = [entry]
      entries.splice(index, 1)
      if (entry.tempId) {
        for (let i = entries.length - 1; i >= 0; i--) {
          if (entries[i].op.id === entry.tempId) dropped.push(...entries.splice(i, 1))
        }
      }
      flush()
      return { entry, error: error ?? { code: 'UNKNOWN', message: '저장하지 못했어요.' }, dropped }
    }
    entry.seq = event.seq
    if (entry.tempId) realIds.set(entry.tempId, String(event.el))
    flush()
    return { entry, event }
  }

  // 스토어가 lastSeq까지 반영했으면 그 안에 든 내 편집은 이제 겹쳐 그리지 않는다.
  function settle(lastSeq) {
    if (lastSeq == null) return false
    const before = entries.length
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].seq != null && entries[i].seq <= lastSeq) entries.splice(i, 1)
    }
    return entries.length !== before
  }

  // 연결이 바뀔 때. 다시 연결되면 확인받지 못한 편집을 같은 키와 본문으로 다시 보낸다(서버가 중복을 거른다).
  function setConnected(value) {
    connected = value
    if (!value) for (const entry of entries) entry.sent = false
    flush()
  }

  // 확정 상태 { elements, order } 위에 확정 전 편집을 겹친 화면용 상태. 원본은 바꾸지 않는다.
  function layer(confirmed) {
    const state = { elements: { ...confirmed.elements }, order: [...confirmed.order] }
    for (const { op } of entries) {
      try {
        if (op.kind === 'create') {
          const id = resolveId(op.element.id)
          if (!state.elements[id]) applyOp(state, { kind: 'create', element: { ...localLinks(op.element), id } })
        } else {
          const id = resolveId(op.id)
          if (!state.elements[id]) continue // 다른 사람이 지웠거나 아직 없는 요소
          if (op.kind === 'update') {
            state.elements[id] = { ...state.elements[id] }
            applyOp(state, { kind: 'update', id, changes: localLinks(op.changes) })
          } else {
            applyOp(state, { kind: 'delete', id })
          }
        }
      } catch {
        // 서버 상태와 맞지 않는 편집은 그리지 않는다. 확인 응답에서 실패로 정리된다.
      }
    }
    return state
  }

  return {
    push,
    ack,
    settle,
    setConnected,
    layer,
    resolveId,
    hasPendingUpdate(id) {
      return entries.some(({ op }) => op.kind === 'update' && resolveId(op.id) === resolveId(id))
    },
    get hasPendingDelete() {
      return entries.some(({ op }) => op.kind === 'delete')
    },
    get size() {
      return entries.length
    },
  }
}
