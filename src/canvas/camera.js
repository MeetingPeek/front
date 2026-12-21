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
