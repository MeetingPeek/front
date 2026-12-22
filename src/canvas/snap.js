// 화살표 자석: 화살표 끝이 도형의 변 가운데나 모서리에 가까우면 그 점에 붙인다.
// 붙은 점은 화살표의 연결(links.js)로 저장해서, 도형을 옮기면 화살표가 따라간다.
export const SNAP_PX = 10 // 화면에서 이 거리 안이면 붙는다. 확대 배율로 나눠 쓴다.

const EDGES = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]]
const DIAMOND_SIDES = [[0.75, 0.25], [0.75, 0.75], [0.25, 0.75], [0.25, 0.25]]
// 종류별로 붙을 수 있는 점(폭과 높이에 대한 비율). 원은 네모 모서리가 선 밖이라 상하좌우만 쓴다.
const ANCHORS = {
  memo: [...EDGES, ...CORNERS],
  rect: [...EDGES, ...CORNERS],
  ellipse: EDGES,
  diamond: [...EDGES, ...DIAMOND_SIDES],
}

export const canSnapTo = el => Boolean(ANCHORS[el.type])

// { x, y, link } link는 화살표에 저장할 연결이다.
export const anchorsFor = el => (ANCHORS[el.type] ?? []).map(([fx, fy]) => ({
  x: el.x + el.width * fx,
  y: el.y + el.height * fy,
  link: { elementId: el.id, x: fx, y: fy },
}))

// 점 가까이(margin 안)에 있는 도형들의 붙을 점
export function anchorsNear(elements, p, margin) {
  return elements
    .filter(el => p.x >= el.x - margin && p.x <= el.x + el.width + margin && p.y >= el.y - margin && p.y <= el.y + el.height + margin)
    .flatMap(anchorsFor)
}

// radius 안에서 가장 가까운 점. 없으면 null
export function nearestAnchor(anchors, p, radius) {
  let best = null
  let distance = radius
  for (const a of anchors) {
    const d = Math.hypot(a.x - p.x, a.y - p.y)
    if (d <= distance) [best, distance] = [a, d]
  }
  return best
}
