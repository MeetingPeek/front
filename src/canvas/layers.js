// 요소의 앞뒤 순서. z가 큰 요소가 앞에 오고, 같으면 나중에 만든 것이 앞에 온다.
// list는 늘 만든 순서(store.order)다. 정렬은 같은 z의 순서를 바꾸지 않는다.
const zOf = el => el.z ?? 0

export const stacked = list => [...list].sort((a, b) => zOf(a) - zOf(b))

// 새 요소가 맨 앞에 오게 하는 z. 가장 큰 z와 같으면 나중에 만든 새 요소가 앞이다.
export const topZ = list => list.reduce((max, el) => Math.max(max, zOf(el)), 0)

// 고른 요소들을 맨 앞(front)이나 맨 뒤(back)로 보내는 수정 목록. 고른 것끼리의 순서는 그대로 둔다.
// 이미 맨 앞(뒤)이면 빈 목록이다.
export function layerChanges(list, ids, edge) {
  const all = stacked(list)
  const picked = all.filter(el => ids.includes(el.id))
  const others = all.filter(el => !ids.includes(el.id))
  if (!picked.length || !others.length) return []
  const there = edge === 'front' ? all.slice(-picked.length) : all.slice(0, picked.length)
  if (there.every(el => ids.includes(el.id))) return []
  const start = edge === 'front' ? zOf(others.at(-1)) + 1 : zOf(others[0]) - picked.length
  return picked.map((el, i) => ({ id: el.id, changes: { z: start + i } })).filter((c, i) => c.changes.z !== zOf(picked[i]))
}
