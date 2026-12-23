// 화살표 연결: 붙은 도형을 옮기거나 크기를 바꾸면 화살표 끝이 따라간다.
//
// 화살표에는 "어느 도형의 어느 점에 붙었는지"만 저장한다: startLink, endLink = { elementId, x, y }
// x, y는 도형 폭과 높이에 대한 비율(0~1)이다. 끝점은 그릴 때마다 도형의 지금 위치로 계산한다.
// 그래서 도형을 옮길 때 화살표를 따로 저장하지 않고, 실시간 공유와 복기에서도 저절로 맞는다.
// points는 붙지 않은 끝의 위치이자, 붙은 도형이 없어졌을 때 쓰는 마지막 위치다.
import { arrowFromPoints } from './ops.js'

export const LINKS = ['startLink', 'endLink']
const round = v => Math.round(v * 10) / 10

// 손으로 그릴 때는 도형에만 붙지만(snap.js), 피크가 넣은 화살표는 텍스트와 표에도 붙는다. 선 요소에는 붙지 않는다.
const canFollow = el => el.type !== 'arrow' && el.type !== 'stroke'
const linked = el => el.type === 'arrow' && Boolean(el.startLink || el.endLink)

function geometry(el, start, end) {
  const { x, y, width, height, points } = arrowFromPoints(el.id, start, end)
  return { x, y, width, height, points }
}

// 붙은 화살표의 끝점을 도형 위치로 다시 계산한 목록. 나머지 요소는 그대로 돌려준다.
export function followLinks(list) {
  if (!list.some(linked)) return list
  const byId = new Map(list.map(el => [el.id, el]))
  return list.map(el => {
    if (!linked(el) || el.points.length < 2) return el
    const ends = [el.points[0], el.points.at(-1)].map(([px, py], i) => {
      const link = el[LINKS[i]]
      const target = link && byId.get(String(link.elementId))
      if (!target || !canFollow(target)) return [el.x + px, el.y + py]
      return [round(target.x + target.width * link.x), round(target.y + target.height * link.y)]
    })
    return { ...el, ...geometry(el, ...ends) }
  })
}

// 고른 요소들(ids)을 함께 옮길 때 이 요소에 저장할 값. el은 followLinks를 거친 모습이다.
// 같이 옮기는 도형과의 연결은 남기고, 남겨 두는 도형과의 연결은 끊는다.
export function moveChanges(el, ids, dx, dy) {
  const at = { x: el.x + dx, y: el.y + dy }
  if (!linked(el)) return at
  const cut = LINKS.filter(k => el[k] && !ids.includes(String(el[k].elementId)))
  return { ...at, width: el.width, height: el.height, points: el.points, ...Object.fromEntries(cut.map(k => [k, null])) }
}

// 도형들(ids)을 지우기 전에, 거기 붙은 화살표를 지금 자리에 두고 연결만 끊는 수정 목록
export function detachChanges(list, ids) {
  return list.flatMap(el => {
    if (!linked(el) || ids.includes(el.id)) return []
    const cut = LINKS.filter(k => el[k] && ids.includes(String(el[k].elementId)))
    if (!cut.length) return []
    const { id, x, y, width, height, points } = el
    return [{ id, changes: { x, y, width, height, points, ...Object.fromEntries(cut.map(k => [k, null])) } }]
  })
}

// 연결의 도형 ID를 바꾼 속성. toId가 null을 주면 연결을 끊는다. 연결이 없으면 받은 그대로다.
export function mapLinks(props, toId) {
  const keys = LINKS.filter(k => props[k])
  if (!keys.length) return props
  return {
    ...props,
    ...Object.fromEntries(keys.map(k => {
      const elementId = toId(props[k].elementId)
      return [k, elementId == null ? null : { ...props[k], elementId }]
    })),
  }
}
