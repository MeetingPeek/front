// 요소를 화면에 그리는 데 쓰는 값. 편집 화면(CanvasView)과 복기 화면이 같이 쓴다.
import { COLORS } from './schema.js'

export const isWriting = el => el?.type === 'memo' || el?.type === 'text'

export function textStyle(el) {
  return {
    color: COLORS[el.textColor],
    fontSize: el.fontSize + 'px',
    textAlign: el.textAlign,
    background: el.fill && COLORS[el.fill],
  }
}

export function boxStyle(el) {
  const size = isWriting(el)
    ? { width: el.width + 'px', minHeight: el.height + 'px' }
    : { width: el.width + 'px', height: el.height + 'px' }
  return { left: el.x + 'px', top: el.y + 'px', ...size, ...(isWriting(el) ? textStyle(el) : {}) }
}

// 마름모: 박스의 네 변 가운데를 잇는다.
export const diamondPoints = ({ x = 0, y = 0, width: w, height: h }) =>
  `${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`

// 화살표 머리: 마지막 점에서 선 방향 반대로 두 갈래를 긋는다.
export function arrowHead(points) {
  if (points.length < 2) return ''
  const [x0, y0] = points[0]
  const [x1, y1] = points[points.length - 1]
  const angle = Math.atan2(y1 - y0, x1 - x0)
  const len = 16
  const wing = a => `${x1 - len * Math.cos(a)} ${y1 - len * Math.sin(a)}`
  return `M${wing(angle - 0.5)} L${x1} ${y1} L${wing(angle + 0.5)}`
}
