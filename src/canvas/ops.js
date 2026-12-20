// 캔버스 요소 상태를 바꾸는 유일한 경로.
// 로컬 조작, 서버에서 받은 변경, 복기 재생이 모두 이 함수를 거치게 한다.
// op 모양은 화면 내부용이다. 서버 이벤트 형식은 팀 합의 뒤에 이 모양으로 옮겨 담는다.
//
//   { kind: 'create', element: { id, type, version?, ...속성 } }
//   { kind: 'update', id, changes: { ...속성 } }
//   { kind: 'delete', id }
//
// 종류마다 어떤 속성이 있고 기본값이 무엇인지는 schema.js의 SCHEMA가 정한다.
//
// state는 { elements: { id: 요소 }, order: [id, ...] } 이다.
// 그리는 순서는 order 배열이 정한다. 객체 키 순서에 맡기면 서버 id가 숫자일 때
// JS가 숫자 키를 먼저 정렬해서 순서가 바뀐다.
import { SCHEMA, checkProps, clone, defaultsFor } from './schema.js'

export { ELEMENT_TYPES } from './schema.js'

const cloneAll = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, clone(v)]))

export function applyOp(state, op) {
  const { elements, order } = state
  switch (op?.kind) {
    case 'create': {
      const { id: rawId, type, version = 0, ...props } = op.element ?? {}
      if (rawId === undefined || rawId === null || rawId === '') throw new Error('create: id가 없습니다')
      const id = String(rawId)
      if (!SCHEMA[type]) throw new Error(`create: 알 수 없는 요소 종류 ${type}`)
      if (elements[id]) throw new Error(`create: 이미 있는 요소 ${id}`)
      // canvas_element.version과 같이 0에서 시작해 수정마다 1씩 오른다.
      if (!Number.isInteger(version) || version < 0) throw new Error(`create: version이 올바르지 않습니다 ${version}`)
      checkProps(type, props, 'create')
      elements[id] = { id, type, ...defaultsFor(type), ...cloneAll(props), version }
      order.push(id)
      return elements[id]
    }
    case 'update': {
      const el = elements[op.id]
      if (!el) throw new Error(`update: 없는 요소 ${op.id}`)
      const changes = op.changes ?? {}
      // 전부 검사한 뒤에 한 번에 적용한다. 반쯤 바뀐 상태를 남기지 않기 위해서다.
      checkProps(el.type, changes, 'update')
      Object.assign(el, cloneAll(changes))
      el.version += 1
      return el
    }
    case 'delete': {
      const el = elements[op.id]
      if (!el) throw new Error(`delete: 없는 요소 ${op.id}`)
      delete elements[op.id]
      order.splice(order.indexOf(el.id), 1)
      // 지운 요소를 돌려준다. 복기에서 그 시점 모습을 보여 주거나 되살릴 때 쓴다.
      return el
    }
    default:
      throw new Error(`알 수 없는 op ${op?.kind}`)
  }
}

// 펜 획과 화살표: 화면 좌표 점들을 받아 바운딩 박스 원점 기준 상대 좌표로 바꾼다.
// 그래서 이동은 모든 요소 종류에서 x, y만 바꾸면 된다.
export function pathElement(id, type, absPoints) {
  const xs = absPoints.map(p => p[0])
  const ys = absPoints.map(p => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    id,
    type,
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    points: absPoints.map(([px, py]) => [px - x, py - y]),
  }
}

export const strokeFromPoints = (id, absPoints) => pathElement(id, 'stroke', absPoints)
export const arrowFromPoints = (id, from, to) => pathElement(id, 'arrow', [from, to])

export function pathData(points) {
  if (!points.length) return ''
  const [first, ...rest] = points
  // 점 하나짜리 획도 보이도록 아주 짧은 선을 붙인다.
  if (!rest.length) return `M${first[0]} ${first[1]} l0.01 0`
  return `M${first[0]} ${first[1]}` + rest.map(p => ` L${p[0]} ${p[1]}`).join('')
}

// DB canvas_element 행 { element_id, type, data(JSONB), version }과 화면 요소를 오가는 변환.
// data에는 그 종류의 속성표에 있는 값만 넣는다. id와 version은 별도 컬럼이다.
export function toRow(el) {
  const data = Object.fromEntries(Object.keys(SCHEMA[el.type]).map(k => [k, clone(el[k])]))
  return { type: el.type, data, version: el.version }
}

// 행을 create op에 넣을 요소로 바꾼다. data에 없는 속성은 create가 기본값으로 채운다.
export function fromRow({ element_id, type, data, version }) {
  return { id: String(element_id), type, ...data, version }
}

// 서버가 받는 펜 획은 최대 2,000점이다(back docs/canvas.md). 넘으면 고르게 덜어 내되 처음과 끝 점은 남긴다.
export function limitPoints(points, max = 2000) {
  if (points.length <= max) return points
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)])
}
