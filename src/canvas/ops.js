// 캔버스 요소 상태를 바꾸는 유일한 경로.
// 로컬 조작, 서버에서 받은 변경, 복기 재생이 모두 이 함수를 거치게 한다.
// op 모양은 화면 내부용이다. 서버 이벤트 형식은 팀 합의 뒤에 이 모양으로 옮겨 담는다.
//
//   { kind: 'create', element: { id, type, x, y, ... } }
//   { kind: 'update', id, changes: { x, y, width, height, text, points } }
//   { kind: 'delete', id }

export const ELEMENT_TYPES = ['memo', 'rect', 'ellipse', 'stroke']
const EDITABLE = ['x', 'y', 'width', 'height', 'text', 'points']

export function applyOp(elements, op) {
  switch (op?.kind) {
    case 'create': {
      const el = op.element
      if (!el?.id) throw new Error('create: id가 없습니다')
      if (!ELEMENT_TYPES.includes(el.type)) throw new Error(`create: 알 수 없는 요소 종류 ${el.type}`)
      if (elements[el.id]) throw new Error(`create: 이미 있는 요소 ${el.id}`)
      elements[el.id] = {
        id: el.id,
        type: el.type,
        x: el.x ?? 0,
        y: el.y ?? 0,
        width: el.width ?? 0,
        height: el.height ?? 0,
        text: el.text ?? '',
        points: el.points ? el.points.map(p => [...p]) : [],
        version: 1,
      }
      return elements[el.id]
    }
    case 'update': {
      const el = elements[op.id]
      if (!el) throw new Error(`update: 없는 요소 ${op.id}`)
      const changes = op.changes ?? {}
      for (const key of Object.keys(changes)) {
        if (!EDITABLE.includes(key)) throw new Error(`update: 바꿀 수 없는 속성 ${key}`)
      }
      Object.assign(el, changes)
      if (changes.points) el.points = changes.points.map(p => [...p])
      el.version += 1
      return el
    }
    case 'delete': {
      const el = elements[op.id]
      if (!el) throw new Error(`delete: 없는 요소 ${op.id}`)
      delete elements[op.id]
      return el
    }
    default:
      throw new Error(`알 수 없는 op ${op?.kind}`)
  }
}

// 펜 획: 화면 좌표 점들을 받아 바운딩 박스 원점 기준 상대 좌표로 바꾼다.
// 그래서 이동은 모든 요소 종류에서 x, y만 바꾸면 된다.
export function strokeFromPoints(id, absPoints) {
  const xs = absPoints.map(p => p[0])
  const ys = absPoints.map(p => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    id,
    type: 'stroke',
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    points: absPoints.map(([px, py]) => [px - x, py - y]),
  }
}

export function pathData(points) {
  if (!points.length) return ''
  const [first, ...rest] = points
  // 점 하나짜리 획도 보이도록 아주 짧은 선을 붙인다.
  if (!rest.length) return `M${first[0]} ${first[1]} l0.01 0`
  return `M${first[0]} ${first[1]}` + rest.map(p => ` L${p[0]} ${p[1]}`).join('')
}
