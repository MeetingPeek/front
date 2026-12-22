// 크기 조절 계산. 상태를 바꾸지 않고, update op에 넣을 changes만 만들어 돌려준다.
import { arrowFromPoints } from './ops.js'
import { TABLE_CELL_MIN } from './schema.js'

export const MIN_SIZE = 20
const round = v => Math.round(v * 10) / 10

// 선택한 요소에 보여 줄 손잡이. 박스는 네 모서리(nw ne sw se), 화살표는 시작점과 끝점이다.
export function handlesFor(el) {
  if (el.type === 'arrow') {
    const a = el.points[0]
    const b = el.points[el.points.length - 1]
    return [
      { name: 'start', x: el.x + a[0], y: el.y + a[1] },
      { name: 'end', x: el.x + b[0], y: el.y + b[1] },
    ]
  }
  const { x, y, width: w, height: h } = el
  return [
    { name: 'nw', x, y },
    { name: 'ne', x: x + w, y },
    { name: 'sw', x, y: y + h },
    { name: 'se', x: x + w, y: y + h },
  ]
}

// 한 축(가로나 세로)의 새 시작과 길이. 반대쪽 변은 고정하고, MIN_SIZE보다 작아지지 않는다.
function axis(start, size, movesStart, d, minimum = MIN_SIZE) {
  let a = start
  let b = start + size
  if (movesStart) a = Math.min(a + d, b - minimum)
  else b = Math.max(b + d, a + minimum)
  return [round(a), round(b - a)]
}

// handle을 (dx, dy)만큼 끌었을 때의 changes.
export function resizeChanges(el, handle, dx, dy) {
  if (el.type === 'arrow') {
    const abs = el.points.map(([px, py]) => [el.x + px, el.y + py])
    const i = handle === 'start' ? 0 : abs.length - 1
    abs[i] = [round(abs[i][0] + dx), round(abs[i][1] + dy)]
    const { x, y, width, height, points } = arrowFromPoints(el.id, abs[0], abs[abs.length - 1])
    return { x, y, width, height, points }
  }

  // 펜 획에서 길이가 0인 축(완전히 수평이나 수직인 선)은 늘릴 기준이 없어서 그대로 둔다.
  const fixedX = el.type === 'stroke' && el.width === 0
  const fixedY = el.type === 'stroke' && el.height === 0
  const tableWidth = el.type === 'table' ? el.cells[0].length * TABLE_CELL_MIN.width : MIN_SIZE
  const tableHeight = el.type === 'table' ? el.cells.length * TABLE_CELL_MIN.height : MIN_SIZE
  const [x, width] = fixedX ? [el.x, 0] : axis(el.x, el.width, handle.includes('w'), dx, tableWidth)
  const [y, height] = fixedY ? [el.y, 0] : axis(el.y, el.height, handle.includes('n'), dy, tableHeight)
  const changes = { x, y, width, height }

  if (el.type === 'stroke') {
    // 점은 박스 원점 기준 상대 좌표라서 비율만 곱하면 된다.
    const sx = el.width ? width / el.width : 1
    const sy = el.height ? height / el.height : 1
    changes.points = el.points.map(([px, py]) => [round(px * sx), round(py * sy)])
  }
  return changes
}
