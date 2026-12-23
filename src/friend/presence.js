// 친구의 접속 상태와 마지막 접속 문구 (F-026, back docs/friend.md).
// 목록의 online·lastSeenAt을 쓰고, 접속 중이면 lastSeenAt은 null입니다.

// 'online' | 'offline' | 'unknown'. 실시간 연결이 끊겨(stale) 바뀐 것을 못 받는 동안에는 단정하지 않습니다.
export function presenceState(friend, stale = false) {
  if (stale || typeof friend.online !== 'boolean') return 'unknown'
  return friend.online ? 'online' : 'offline'
}

export const PRESENCE_LABEL = { online: '접속 중', offline: '오프라인', unknown: '접속 상태 확인 중' }

const MINUTE = 60_000
const pad = n => String(n).padStart(2, '0')

// 1시간 안이면 '5분 전', 그 전이면 '오늘 14:20', '어제 14:20', '12월 20일 14:20', 해가 다르면 '2025년 12월 20일'
export function lastSeenText(at, now = Date.now()) {
  const seen = new Date(at ?? NaN)
  if (Number.isNaN(seen.getTime())) return ''
  const minutes = Math.floor((now - seen) / MINUTE)
  if (minutes < 1) return '방금 전' // 서버와 시계가 조금 어긋나 미래로 보여도 여기로 옵니다.
  if (minutes < 60) return `${minutes}분 전`
  const today = new Date(now)
  const time = `${pad(seen.getHours())}:${pad(seen.getMinutes())}`
  const isDay = back => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back).toDateString() === seen.toDateString()
  if (isDay(0)) return `오늘 ${time}`
  if (isDay(1)) return `어제 ${time}`
  const date = `${seen.getMonth() + 1}월 ${seen.getDate()}일`
  return seen.getFullYear() === today.getFullYear() ? `${date} ${time}` : `${seen.getFullYear()}년 ${date}`
}

// 친구 줄에 마우스를 올리거나 포커스했을 때 보이는 말풍선 문구
export function presenceText(friend, stale = false, now = Date.now()) {
  const state = presenceState(friend, stale)
  if (state === 'online') return '지금 접속 중'
  if (state === 'unknown') return '접속 상태를 확인하고 있어요'
  const text = lastSeenText(friend.lastSeenAt, now)
  return text ? `마지막 접속: ${text}` : '마지막 접속 기록이 없어요'
}
