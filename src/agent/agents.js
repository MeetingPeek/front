// AI 에이전트 표시 규칙. 화면 기준은 prototype-site/agent.js, docs/ai-features.md 10번.
// 이름은 언제나 "주인의 서비스"이고 애칭은 없다. 사람은 동그라미, 에이전트는 네모.

import { displayNickname } from '../app/nickname.js'
import { shortName } from '../app/slideName.js'

// 고를 수 있는 서비스와 기본 연결 방식. 방식은 서비스에 맞춰 정하고 사용자에게 묻지 않는다.
export const SERVICES = [
  { name: '뮤즈', mode: 'API' },
  { name: '피클', mode: 'BROWSER' },
  { name: '닷츠', mode: 'API' },
  { name: '클로드', mode: 'API' },
]
export const AGENT_MESSAGE_LIMIT = 2000

export const agentName = agent => `${displayNickname(agent.ownerNickname)}의 ${agent.serviceName}`
// 토스트나 제목 같은 문장에 넣을 때: 주인 닉네임이 길면 줄인다.
export const shortAgentName = agent => agentName({ ...agent, ownerNickname: shortName(displayNickname(agent.ownerNickname)) })

// 빼꼼 내다보는 캐릭터 색 [배경, 몸]. 파랑(피크)과 초록(채팅의 접속 표시)은 쓰지 않는다.
const COLORS = [['#ffe1e6', '#ff8a9f'], ['#fff0bd', '#ffbf2e'], ['#e8e1ff', '#a48bf5'], ['#ffe5d3', '#ff9a5c']]

// 아는 서비스는 서로 다른 색, 처음 보는 서비스는 이름마다 정해진 색.
export function agentColors(service) {
  const known = SERVICES.findIndex(s => s.name === service)
  const index = known >= 0 ? known : [...service].reduce((sum, c) => sum + c.codePointAt(0), 0)
  return COLORS[index % COLORS.length]
}

// 회의 헤더: 넷까지는 모두, 더 많으면 셋과 +N. 같은 서비스가 여럿이면 서로 다른 서비스를 먼저 보여 준다.
export function stackAgents(agents) {
  const first = agents.filter((a, i) => agents.findIndex(b => b.serviceName === a.serviceName) === i)
  const order = [...first, ...agents.filter(a => !first.includes(a))]
  const count = order.length > 4 ? 3 : 4
  return { shown: order.slice(0, count), rest: order.slice(count) }
}

// 받침에 맞는 조사: josa('뮤즈', '을', '를') → '뮤즈를'. 한글이 아니면 받침이 없는 것으로 본다.
export function josa(word, closed, open) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  return word + (code >= 0 && code < 11172 && code % 28 ? closed : open)
}

// 채팅에서 내 말로 볼지. 내 에이전트의 말도 who는 나라서 payload.agent를 먼저 본다.
export const isMyMessage = (message, userId) => !message.payload?.agent && message.who === userId

// 에이전트 대화창에 붙여넣을 초대장. 주소는 기록에 남기 쉬우므로 API 방식의 토큰은 헤더 안내에만 적는다.
export function inviteLetter(invite, { meetingTitle, origin }) {
  const how = invite.mode === 'BROWSER'
    ? [
        '아래 링크를 브라우저로 열어 줘. 처음 발급 후 2시간 동안은 같은 링크로 다시 들어올 수 있어.',
        new URL(invite.webUrl, origin).href,
        "링크는 외부에 노출하지 마. '나가기'를 누르면 링크도 닫혀.",
      ]
    : ['아래 안내를 읽고 그대로 따라 해 줘.', `${origin}/api/agent/guide`, `요청 헤더: X-Agent-Token: ${invite.token}`]
  return [
    `MeetingPeek 회의에 '${agentName(invite)}'로 참여해 줘.`,
    meetingTitle && `회의: ${meetingTitle}`,
    invite.rolePrompt && `부탁할 일: ${invite.rolePrompt}`,
    invite.readOnly && '채팅에는 쓰지 말고 읽기만 해 줘.',
    ...how,
  ].filter(Boolean).join('\n')
}
