// 캔버스 되돌리기(Ctrl+Z)와 다시 실행(Ctrl+Shift+Z, Ctrl+Y).
// 여럿이 같이 편집하는 보드라 규칙이 있다.
//   - 내가 한 조작만 되돌린다. 기록은 이 탭에만 있다.
//   - 되돌리기도 새 조작(생성, 수정, 삭제)으로 보낸다. 서버 기록을 지우지 않으니 복기와 변경 이력이 그대로 맞다.
//   - 내가 바꾼 뒤 다른 사람이 같은 속성을 또 바꿨으면 그 요소는 되돌리지 않는다(남의 작업을 덮지 않는다).
//   - 지운 요소를 되살리면 서버가 새 번호를 준다. 그 뒤 기록은 옛 번호를 새 번호로 바꿔 읽는다(alias).
//     원본 번호(restoredFrom)를 함께 보내 변경 이력이 이어지게 한다. 원본의 마지막 순번은 서버가 채운다.
//     화살표 연결 속 도형 번호도 같이 바꾸고, 보드에 없는 도형과의 연결은 끊는다.
import { LINKS, mapLinks } from './links.js'
import { SCHEMA, clone } from './schema.js'

export const UNDO_LIMIT = 50

// 화살표 연결은 서버를 거치면 키 순서와 도형 ID(임시 → 서버 번호)가 달라질 수 있다. 붙은 점으로 비교하고, ID는 둘 다 서버 번호일 때만 본다.
const isServerId = id => /^\d+$/.test(String(id))
function same(a, b) {
  if (a?.elementId == null || b?.elementId == null) return JSON.stringify(a) === JSON.stringify(b)
  const ids = [a.elementId, b.elementId].map(String)
  return a.x === b.x && a.y === b.y && (ids[0] === ids[1] || !ids.every(isServerId))
}
const pick = (el, keys) => Object.fromEntries(keys.map(k => [k, clone(el[k])]))

// 지운 요소를 다시 만들 때 쓸 모습: 그 종류의 속성만 담는다(버전, 작성자 같은 서버 값은 빼고).
export const snapshot = el => ({ type: el.type, ...pick(el, Object.keys(SCHEMA[el.type] ?? {})) })

// 보낸 조작 하나를 기록 한 단계로 만든다. current는 조작 직전의 요소다(생성이면 없다).
export function stepFor(op, current) {
  if (op.kind === 'create') return { kind: 'create', id: op.element.id }
  if (!current) return null
  if (op.kind === 'update') return { kind: 'update', id: op.id, before: pick(current, Object.keys(op.changes)), after: clone(op.changes) }
  if (op.kind === 'delete') return { kind: 'delete', id: op.id, element: snapshot(current) }
  return null
}

// 한 단계를 되돌리는 조작. lookup(id)는 지금 보드의 요소(없으면 undefined)다.
// 되돌릴 수 없으면 { skipped: 'gone' | 'changed' }를 준다.
export function inverseOf(step, lookup, newId) {
  const el = lookup(step.id)
  if (step.kind === 'create') {
    return el ? { op: { kind: 'delete', id: step.id, baseVersion: el.version, undoCreate: true } } : { skipped: 'gone' }
  }
  if (step.kind === 'update') {
    if (!el) return { skipped: 'gone' }
    if (!Object.entries(step.after).every(([k, v]) => same(el[k], v))) return { skipped: 'changed' }
    const op = { kind: 'update', id: step.id, changes: clone(step.before) }
    // 본문 수정은 서버가 버전을 확인한다(back docs/canvas.md).
    if (['text', 'cells', 'columnWidths', 'rowHeights'].some(key => key in step.before)) op.baseVersion = el.version
    return { op }
  }
  if (step.kind === 'delete') {
    if (el) return { skipped: 'changed' }
    const id = newId()
    return {
      op: { kind: 'create', element: { ...clone(step.element), id }, restoredFrom: { elementId: step.id } },
      alias: [step.id, id],
    }
  }
  return { skipped: 'gone' }
}

// rid(id)는 임시 ID를 서버 번호로 바꾼다. 기록에는 임시 ID가, 화살표 연결에는 서버 번호가 남아 있을 수 있어 alias는 둘 다로 찾는다.
export function createUndoHistory(limit = UNDO_LIMIT, rid = id => id) {
  const undos = []
  const redos = []
  const alias = new Map()
  const trim = list => { while (list.length > limit) list.shift() }
  const resolve = id => {
    id = String(id)
    const seen = new Set()
    while (!seen.has(id)) {
      seen.add(id)
      id = alias.get(id) ?? alias.get(String(rid(id))) ?? id
    }
    return id
  }
  const current = id => rid(resolve(id))
  // 역조작 속 화살표 연결을 지금 있는 도형(이 묶음에서 되살리는 도형 포함)으로 맞춘다. 없는 도형과의 연결은 끊는다.
  function relink(ops, lookup) {
    const revived = new Set(ops.filter(op => op.kind === 'create').map(op => op.element.id))
    const toId = id => {
      const now = current(id)
      return revived.has(now) || lookup(now) ? now : null
    }
    return ops.map(op => {
      if (op.kind === 'create') return { ...op, element: mapLinks(op.element, toId) }
      if (op.kind === 'update') return { ...op, changes: mapLinks(op.changes, toId) }
      return op
    })
  }
  return {
    resolve,
    // 새로 한 조작 묶음. 새 조작을 하면 다시 실행할 것들은 버린다.
    push(entry) {
      if (!entry?.length) return
      undos.push(entry)
      trim(undos)
      redos.length = 0
    },
    // 되돌리기(또는 다시 실행) 묶음을 꺼내 역조작을 만든다. 뒤에 한 단계부터 거꾸로 되돌린다.
    take(direction, lookup, newId) {
      const entry = (direction === 'undo' ? undos : redos).pop()
      if (!entry) return null
      const ops = []
      const skipped = []
      for (const step of [...entry].reverse()) {
        const now = { ...step, id: resolve(step.id) }
        if (step.kind === 'update') now.after = mapLinks(step.after, current)
        const result = inverseOf(now, lookup, newId)
        if (!result.op) {
          skipped.push(result.skipped)
          continue
        }
        ops.push(result.op)
        if (result.alias) {
          const [from, to] = result.alias
          alias.set(from, to)
          alias.set(String(rid(from)), to)
        }
      }
      // 붙은 화살표는 도형보다 나중에 만든다. 보내는 쪽(outbox.js)이 먼저 만든 도형의 서버 번호만 기다려 주기 때문이다.
      const linked = op => op.kind === 'create' && LINKS.some(k => op.element[k])
      const ordered = [...ops.filter(op => !linked(op)), ...ops.filter(linked)]
      return { entry, ops: relink(ordered, lookup), skipped }
    },
    // 꺼낸 묶음을 그대로 되돌려 놓는다(지금은 보낼 수 없을 때).
    giveBack(direction, entry) {
      ;(direction === 'undo' ? undos : redos).push(entry)
    },
    // 역조작을 보낸 뒤, 그 역조작의 기록을 반대쪽에 쌓는다.
    settle(direction, entry) {
      if (!entry?.length) return
      const list = direction === 'undo' ? redos : undos
      list.push(entry)
      trim(list)
    },
    get canUndo() { return undos.length > 0 },
    get canRedo() { return redos.length > 0 },
  }
}
