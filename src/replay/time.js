// 복기 화면의 날짜·시간 글자. 기록이 여러 날에 걸치면 날짜를, 해가 바뀌면 연도까지 붙인다.
const timeFormat = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dayFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })

// events는 순번대로 정리된 배열이라 처음과 끝만 비교한다.
// 반환: 시각을 { date, time, text }로 읽는 함수. 하루짜리 기록이면 date는 빈 문자열이다.
export function timeReader(events) {
  const first = new Date(events[0]?.at)
  const last = new Date(events.at(-1)?.at)
  const sameYear = first.getFullYear() === last.getFullYear()
  const sameDay = first.toDateString() === last.toDateString()
  return at => {
    const when = new Date(at)
    const day = sameDay ? '' : dayFormat.format(when)
    const date = sameYear ? day : `${when.getFullYear()}년 ${day}`
    const time = timeFormat.format(when)
    return { date, time, text: date ? `${date} ${time}` : time }
  }
}
