// 왼쪽 줄에서 칸보다 긴 이름을 끝까지 보여 주는 데 필요한 값.
const SPEED = 45 // 1초에 움직이는 px
const MOVING = 0.85 // 한 번 가는 시간 중 실제로 움직이는 비율. 나머지는 양 끝에서 멈춘다 (chat-rail.css의 3%~88%)

// 칸에 다 들어가면 null. 넘치면 움직일 거리(px)와 한 번 가는 데 걸리는 시간(초).
export function nameSlide(fullWidth, visibleWidth) {
  const distance = Math.ceil(fullWidth - visibleWidth)
  if (distance <= 0) return null
  return { distance, seconds: Math.max(1.2, Math.round(distance / SPEED / MOVING * 10) / 10) }
}
