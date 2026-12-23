// 피크 패널에 들어가는 화면 목록. 새 기능은 화면 파일을 만들고 여기에 한 줄 더하면 메뉴와 패널에 나온다.
//
// 화면이 받는 props: meetingId, timeOf(at) → 화면에 쓰는 시각
// 화면이 보내는 이벤트: busy(Boolean) 답을 준비하는 중이면 피크가 읽는 표정을 짓는다
// 근거 목록은 PeekSources.vue, 대기와 실패는 PeekStatus.vue를 함께 쓴다.
// hidden: 메뉴에는 넣지 않는다(아래 입력창이나 보드 메뉴에서 연다)
// icon: 24x24 선 그림의 path, note(peek): 메뉴에서 제목 아래에 보일 설명
import AskView from './AskView.vue'
import BoardPlanView from './BoardPlanView.vue'
import CatchUpView from './CatchUpView.vue'
import LostIdeasView from './LostIdeasView.vue'
import MeetingSummaryView from './MeetingSummaryView.vue'

export const VIEWS = [
  {
    id: 'catch-up',
    title: '캐치업',
    icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    note: peek => (peek.base === null ? '지금까지의 회의를 요약해요'
      : peek.missed.length ? `못 본 변경 ${peek.missed.length}개` : '새로운 내용이 없어요'),
    component: CatchUpView,
  },
  {
    id: 'decisions',
    title: '결정과 미해결 이슈',
    icon: 'M4 6h16M4 12h10m-10 6h7m4-1 2 2 4-5',
    note: () => '정리한 내용을 채팅이나 보드에 남겨요',
    component: MeetingSummaryView,
    props: { mode: 'decisions' },
  },
  {
    id: 'minutes',
    title: '30초 회의록',
    icon: 'M6 3h9l4 4v14H6zm9 0v5h4M9 12h7m-7 4h7',
    note: () => '회의 결론과 담당자별 할 일을 정리해요',
    component: MeetingSummaryView,
    props: { mode: 'minutes' },
  },
  {
    id: 'board-plan',
    title: '보드에 정리',
    icon: 'M4 4h7v7H4zM15 5h5M15 9h5M4 16h5M4 20h5M14 14h6v6h-6z',
    note: () => '결정과 할 일을 보드에 미리 그려 봐요',
    component: BoardPlanView,
  },
  {
    id: 'lost-ideas',
    title: '버린 아이디어',
    icon: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6m4-6v6',
    note: () => '지운 메모를 찾아 다시 가져와요',
    component: LostIdeasView,
  },
  { id: 'ask', title: '질문', hidden: true, component: AskView },
]
