// 끝없는 캔버스의 화면 위치와 배율 (FigJam처럼 경계가 없다).
// cam = { x, y, z }: 보드 원점(0, 0)이 화면 안의 (x, y)에 오고, 보드 1px이 화면 z px로 보인다.
// 요소 좌표는 늘 보드 좌표이고, 화면을 옮기거나 확대해도 바뀌지 않는다.

export const ZOOM = { min: 0.25, max: 3 }

export const clampZoom = z => Math.min(ZOOM.max, Math.max(ZOOM.min, z))

// 화면 안의 점(캔버스 영역 왼쪽 위 기준)을 보드 좌표로
export function toWorld(cam, sx, sy) {
  return { x: (sx - cam.x) / cam.z, y: (sy - cam.y) / cam.z }
}

// 화면을 (dx, dy)만큼 끌면 보드도 그만큼 따라 움직인다.
export function panBy(cam, dx, dy) {
  return { ...cam, x: cam.x + dx, y: cam.y + dy }
}

// 화면 안의 점 (sx, sy) 아래 보드 위치가 그대로 있도록 확대·축소한다(마우스 위치 기준).
export function zoomAt(cam, sx, sy, factor) {
  const z = clampZoom(cam.z * factor)
  const k = z / cam.z
  return { x: sx - (sx - cam.x) * k, y: sy - (sy - cam.y) * k, z }
}

// 두 손가락 확대와 이동. from, to: 두 손가락의 처음 위치와 지금 위치([점, 점], 화면 좌표), cam: 처음의 화면.
// 손가락 아래에 있던 보드 위치가 손가락을 따라오도록, 벌린 만큼 키우고 가운데가 움직인 만큼 옮긴다.
export function pinch(cam, from, to) {
  const gap = ([a, b]) => Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
  const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const start = middle(from)
  const now = middle(to)
  return panBy(zoomAt(cam, start.x, start.y, gap(to) / gap(from)), now.x - start.x, now.y - start.y)
}

// 휠 한 번의 확대 배율. 트랙패드 핀치처럼 작은 값이 여러 번 와도 부드럽게 커진다.
export const wheelFactor = deltaY => Math.exp(-Math.max(-100, Math.min(100, deltaY)) * 0.002)

// 요소들을 모두 감싸는 상자. 요소가 없으면 null
export function contentBox(list) {
  if (!list.length) return null
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const el of list) {
    left = Math.min(left, el.x)
    top = Math.min(top, el.y)
    right = Math.max(right, el.x + (el.width ?? 0))
    bottom = Math.max(bottom, el.y + (el.height ?? 0))
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// 처음 열 때의 화면: 요소들이 모인 곳의 가운데를 화면 가운데에 둔다. 없으면 보드 원점을 가운데에 둔다.
export function centerOn(box, width, height) {
  const cx = box ? box.x + box.width / 2 : 0
  const cy = box ? box.y + box.height / 2 : 0
  return { x: Math.round(width / 2 - cx), y: Math.round(height / 2 - cy), z: 1 }
}

// 화면 맞춤(Fit): 요소들을 감싸는 상자가 여백(inset)을 뺀 안쪽 영역에 모두 들어오도록 배율을 고르고 가운데에 둔다.
// 작은 요소 하나를 맞춘다고 크게 부풀리지 않도록 maxZoom(기본 100%)보다 키우지 않는다. 요소가 없으면 보드 원점을 가운데에 둔다.
export function fitView(box, width, height, inset = {}, maxZoom = 1, minZoom = ZOOM.min) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = inset
  const w = Math.max(1, width - left - right)
  const h = Math.max(1, height - top - bottom)
  const fit = Math.min(maxZoom, box?.width > 0 ? w / box.width : Infinity, box?.height > 0 ? h / box.height : Infinity)
  const z = box ? Math.max(minZoom, Math.min(ZOOM.max, fit)) : 1
  const cx = box ? box.x + box.width / 2 : 0
  const cy = box ? box.y + box.height / 2 : 0
  return { x: Math.round(left + w / 2 - cx * z), y: Math.round(top + h / 2 - cy * z), z }
}

// 화면 가운데를 기준으로 배율을 to로 맞춘다(확대·축소 버튼, 100% 되돌리기).
export function zoomTo(cam, to, width, height) {
  return zoomAt(cam, width / 2, height / 2, clampZoom(to) / cam.z)
}

// 확대·축소 버튼과 Ctrl + +/- 한 번의 배율
export const ZOOM_STEP = 1.25

// 보드 위의 점이 화면(캔버스 영역)의 어디에 보이는지
export function toScreen(cam, wx, wy) {
  return { x: cam.x + wx * cam.z, y: cam.y + wy * cam.z }
}

// 보드 위의 점을 화면 가운데로 가져오는 화면 위치. 배율은 그대로 둔다(F-025 "누르면 그 위치로 이동").
export function centerAt(cam, wx, wy, width, height) {
  return { ...cam, x: Math.round(width / 2 - wx * cam.z), y: Math.round(height / 2 - wy * cam.z) }
}

// 화면 밖 참여자 방향 표시(F-025). 점이 여백(inset)을 뺀 안쪽 사각형 안에 보이면 null,
// 밖이면 사각형 가운데에서 그 점으로 가는 선이 안쪽 사각형 테두리와 만나는 곳과 방향(라디안)을 돌려준다.
export function edgeMarker(point, width, height, inset = {}) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = inset
  const x0 = left, x1 = width - right, y0 = top, y1 = height - bottom
  if (x1 <= x0 || y1 <= y0) return null
  if (point.x >= x0 && point.x <= x1 && point.y >= y0 && point.y <= y1) return null
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const dx = point.x - cx, dy = point.y - cy
  const t = Math.min(dx ? (x1 - x0) / 2 / Math.abs(dx) : Infinity, dy ? (y1 - y0) / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * t, y: cy + dy * t, angle: Math.atan2(dy, dx) }
}
