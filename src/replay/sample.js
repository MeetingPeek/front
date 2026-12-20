// 서버 연동 전 복기 화면 확인용 예시 회의 (front issue #1).
// 확인할 것: 메모를 옮기기 전과 후의 채팅을 누르면 메모 위치가 다르다. 지운 메모도 그 전 시점에서는 보인다.
export const SAMPLE_MEETING = {
  meetingId: 7,
  title: '첫 진입 플로우 설계',
  members: { 5: '황성민', 8: '강현준', 9: '이서윤' },
  me: 5,
}

const at = (h, m) => `2026-12-20T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`
const memo = (x, y, text, fill = 'yellow') => ({ type: 'MEMO', data: { x, y, width: 176, height: 156, text, fill } })

const raw = [
  // 10:00 ~ 10:04 첫 구간: 아이디어 꺼내기
  ['CHAT', 8, null, { messageId: 101, content: '로그인 직후 첫 화면부터 정해 봐요.' }, at(10, 0)],
  ['ELEMENT_CREATE', 8, 31, memo(120, 120, '친구 목록이 첫 화면'), at(10, 1)],
  ['ELEMENT_CREATE', 5, 32, memo(380, 120, '워크스페이스 바로가기', 'blue'), at(10, 2)],
  ['CHAT', 5, null, { messageId: 102, content: '워크스페이스 바로가기는 오른쪽에 두면 어때요?' }, at(10, 3)],
  ['ELEMENT_UPDATE', 5, 32, { data: { x: 640, y: 120 } }, at(10, 4)],
  ['CHAT', 9, null, { messageId: 103, content: '옮기니까 흐름이 더 잘 보여요.' }, at(10, 4)],
  // 10:12 ~ 10:15 둘째 구간: 화살표와 정리
  ['ELEMENT_CREATE', 9, 33, { type: 'ARROW', data: { x: 300, y: 196, width: 330, height: 0, points: [[0, 0], [330, 0]] } }, at(10, 12)],
  ['ELEMENT_CREATE', 8, 34, memo(380, 340, '초대 링크는 나중에', 'pink'), at(10, 13)],
  ['CHAT', 8, null, { messageId: 104, content: '초대 링크는 이번 범위에서 빼죠.' }, at(10, 14)],
  ['ELEMENT_DELETE', 8, 34, null, at(10, 15)],
  // 10:21 셋째 구간: 결론
  ['ELEMENT_UPDATE', 5, 31, { data: { text: '친구 목록이 첫 화면 (확정)', fill: 'green' } }, at(10, 21)],
  ['CHAT', 5, null, { messageId: 105, content: '첫 화면은 친구 목록으로 확정할게요.' }, at(10, 21)],
]

export const SAMPLE_EVENTS = raw.map(([type, who, el, payload, time], i) => ({ seq: i + 1, type, who, el, payload, at: time }))
