// 칸보다 긴 이름을 끝까지 보여 주는 데 필요한 값 (SlideName.vue).
const SPEED = 45 // 1초에 움직이는 px
const MOVING = 0.85 // 한 번 가는 시간 중 실제로 움직이는 비율. 나머지는 양 끝에서 멈춘다 (slide-name.css의 3%~88%)

// 칸에 다 들어가면 null. 넘치면 움직일 거리(px)와 한 번 가는 데 걸리는 시간(초).
export function nameSlide(fullWidth, visibleWidth) {
  const distance = Math.ceil(fullWidth - visibleWidth)
  if (distance <= 0) return null
  return { distance, seconds: Math.max(1.2, Math.round(distance / SPEED / MOVING * 10) / 10) }
}

// 토스트처럼 폭으로 줄일 수 없는 문장에 넣는 이름. 뒤에 오는 말이 밀려나지 않게 글자 수로 줄인다.
export function shortName(name, max = 16) {
  const letters = [...name]
  return letters.length > max ? `${letters.slice(0, max).join('')}…` : name
}
