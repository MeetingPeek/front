// 여러 개 선택 (prototype-site: Ctrl/Shift+클릭, Shift+빈 곳 드래그 범위 선택, Ctrl+A).

// Ctrl/Shift+클릭: 이미 골랐으면 빼고, 아니면 더한다.
export const toggle = (ids, id) => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])

// 두 점으로 만든 상자 { x, y, width, height }
export function boxFrom(x0, y0, x1, y1) {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }
}

// 범위 선택: 상자에 조금이라도 닿은 요소를 모두 고른다. 처음 골라 둔 것(base)은 그대로 둔다.
// 모든 요소 종류가 x, y, width, height를 가진다(펜 획과 화살표도 바운딩 박스).
export function hitBox(list, box, base = []) {
  const hit = list
    .filter(el => el.x <= box.x + box.width && el.x + (el.width ?? 0) >= box.x
      && el.y <= box.y + box.height && el.y + (el.height ?? 0) >= box.y)
    .map(el => el.id)
  return [...new Set([...base, ...hit])]
}
