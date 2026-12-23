// 피크에게 묻기. 회의 질문과 "왜 이렇게 됐어?"(요소 변경 이유)를 같은 대화에 쌓는다.
// 대화는 회의에 있는 동안 이 브라우저에만 둔다. 서버에 저장하거나 다른 참여자에게 보내지 않는다.
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { ApiError } from '../http.js'
import { askMeeting, routePeekInput } from './api.js'
import { usePeek } from './store.js'

export const QUESTION_MAX = 500

// 하단 입력창의 말이 기능 실행 명령이면 그 화면 id, 아니면 null(질문으로 보낸다).
// 질문을 명령으로 잘못 보면 답을 못 받으므로, 애매하면 질문으로 본다.
const QUESTION = /[?？]|왜|뭐|뭘|뭔|무엇|무슨|누가|누구|언제|어디|어느|어떤|어떻게|얼마|몇|이유|(나요|까|까요|는지|가요)[\s.!~]*$/
// "있었어", "지웠나"처럼 받침 ㅆ 뒤에서 끝나는 말도 묻는 말로 본다. 받침을 보려고 자모로 풀어서 찾는다.
const ASKS_PAST = new RegExp('\u11BB(어|어요|나|니|지|지요|죠)?[\\s.!~]*$'.normalize('NFD'))
// "정리해줘", "만들어 줘", "정리 좀 부탁해"처럼 할 일이 문장 끝에 와야 명령이다.
const endsWith = verbs => new RegExp(`(${verbs})\\S*(\\s+(좀|줘|주세요|해\\S*|보여\\S*|알려\\S*|부탁\\S*))*[\\s.!~]*$`)
const COMMANDS = [
  ['catch-up', /캐치업|못\s?본|놓친/, /./],
  ['minutes', /회의록|할\s?일/, endsWith('만들|정리|뽑|작성')],
  ['decisions', /결정|이슈|미해결/, endsWith('정리|나누|나눠|뽑')],
]
// 버린 아이디어는 전체 목록을 달라는 말만 명령이다. 정해 둔 말 말고 다른 말(주제, 사람, 시점)이 섞이면 질문으로 찾는다.
const LOST_LIST = new RegExp('^((아까|방금|전에|지금까지|우리가|이|회의에서|이번|전체|모든|혹시|다시)\\s+)*'
  + '(버린|버렸던|버려진|지운|지웠던|지워진|삭제한|삭제했던|삭제된|없앤)\\s*(아이디어|메모|요소|내용|항목|거|것|걸)(들)?(을|를)?'
  + '(\\s*(목록|리스트)(을|를)?)?(\\s*(좀|다|모두|전부|다시))*(\\s*(찾아|보여|알려|꺼내)\\s*(봐|줘|줘요|주세요|줄래))?[\\s.!~]*$')
export function commandView(text) {
  if (QUESTION.test(text) || ASKS_PAST.test(text.normalize('NFD'))) return null
  if (LOST_LIST.test(text.trim())) return 'lost-ideas'
  return COMMANDS.find(([, topic, action]) => topic.test(text) && action.test(text))?.[0] ?? null
}

// --- 보드에 정리(boardPlan.js)로 보낼 말 (ai docs/board-plan.md 3절) ---
// "바꿔줘"처럼 부탁으로 끝나면 의문사가 있어도 시키는 말이다. 다만 알려 달라는 부탁은 질문이다.
const POLITE = /(줄래요?|주실래요?|주시겠어요|(줄|주실)\s*수\s*있\S*)[\s.!~?？]*$/ // "넣어 줄래?" → "넣어 줘"
const REQUEST = /(줘요?|주세요|주라|부탁\S*)[\s.!~?？]*$/
const TELL_ME = /(알려|설명|찾아|말해|보여|요약)\S*(\s*(줘요?|주세요|부탁\S*))*[\s.!~?？]*$/
const asksInfo = text => TELL_ME.test(text)
  || (!REQUEST.test(text) && (QUESTION.test(text) || ASKS_PAST.test(text.normalize('NFD'))))
const TO_BOARD = /(보드|캔버스)\s*(위|에|로)(?!\s*(있|나온|적힌|적은|올라))/
const DRAW = endsWith('정리|넣|올려|올리|그려|그리|만들|추가|붙여|띄워|배치|옮겨')
const EDIT = endsWith('넣|올려|올리|반영|승인|확정|취소|그만|되돌|바꿔|바꾸|고쳐|수정|빼|지워|삭제|제외|추가|합쳐|나눠|나누|줄여|늘려|다듬|옮겨|이동|이어|연결|정렬|배치|그려')
const LOOK = /색|초록|녹색|노란|노랑|분홍|핑크|파란|파랑|하늘|하얀|흰|표로|표를|화살표|카드|초안|점선|오른쪽|왼쪽|위로|위쪽|아래|가로|세로|격자|나란히/
const SAY_YES_OR_NO = /^((응|어|네|넵|넹|예|그래|좋아|좋아요|좋네|ㅇㅇ|ㅇㅋ|ok|okay|오케이|이대로|그대로|됐어|됐어요|아니|아니야|안\s?넣을래|안\s?넣을게)[\s,.!~]*)+$/i
const UNDO = endsWith('되돌|취소|빼|지워|삭제')
const JUST_PUT = /방금|아까|직전|넣은|올린|추가한|되돌/

// 하단 입력창의 말을 보드 정리로 보낼지. 아니면 commandView와 질문이 이어받는다.
export function toBoardPlan(text, { hasDrafts = false, hasRecentCommit = false, view = '' } = {}) {
  const words = text.trim().replace(POLITE, '줘')
  if (hasDrafts && SAY_YES_OR_NO.test(words)) return true
  if (asksInfo(words)) return false
  const here = view === 'board-plan'
  if (hasDrafts) {
    if (here) return true
    if (LOOK.test(words)) return REQUEST.test(words) || EDIT.test(words) || /로[\s.!~]*$/.test(words)
    return TO_BOARD.test(words) || (EDIT.test(words) && !commandView(words))
  }
  if (hasRecentCommit && UNDO.test(words) && JUST_PUT.test(words)) return true
  return DRAW.test(words) && (TO_BOARD.test(words) || (here && !/회의록|캐치업/.test(words)))
}

// --- 입력창 라우터 (ai docs/peek-route.md) ---
// 확실한 말은 여기서 바로 고르고, 애매한 말만 서버의 가벼운 분류기에 묻는다. 서버가 답하지 못하면 규칙으로 고른다.
const TARGETS = ['board-plan', 'catch-up', 'decisions', 'minutes', 'lost-ideas', 'ask']
const FEATURE = /보드|캔버스|회의록|할\s?일|캐치업|못\s?본|놓[친쳤]|자리\s?비|비운|결정|이슈|미해결|정해진|버[린렸려]|지[운웠워]|삭제|없[앤애앴]|취소|되돌|정리|요약/

export const fallbackRoute = (text, state) => (toBoardPlan(text, state) ? 'board-plan' : commandView(text) ?? 'ask')

// 확실하면 보낼 곳, 애매하면 null
export function fastRoute(text, state = {}) {
  if (toBoardPlan(text, state)) return 'board-plan'
  const command = commandView(text)
  // "캐치업을 캔버스에 보여줘"처럼 보드까지 말하면 어느 쪽인지 확실하지 않다.
  if (command) return /보드|캔버스/.test(text) ? null : command
  if (FEATURE.test(text)) return null
  const words = text.trim().replace(POLITE, '줘')
  if (asksInfo(words)) return 'ask'
  // 기능 이름 없이 시키는 말("한눈에 그려줘")과, 초안을 두고 하는 말("담당자도 같이")도 애매하다.
  return state.hasDrafts || REQUEST.test(words) ? null : 'ask'
}

// 서버는 5초 안에 답하기로 했다. 연결이 멈춰도 입력창이 오래 잠기지 않게 조금 더 기다렸다가 끊는다.
export const ROUTE_TIMEOUT = 6000

// 보낼 곳을 정한다. 회의를 떠났거나(signal) 로그인이 만료됐으면 null이고, 그 밖의 실패는 조용히 규칙으로 고른다.
export async function routeInput(token, meetingId, text, state, { signal, onExpired, timeout = ROUTE_TIMEOUT } = {}) {
  const fast = fastRoute(text, state)
  if (fast) return fast
  const request = new AbortController()
  const stop = () => request.abort()
  signal?.addEventListener('abort', stop)
  const timer = setTimeout(stop, timeout)
  try {
    const answer = await routePeekInput(token, meetingId, { text, ...state, signal: request.signal })
    if (signal?.aborted) return null
    return TARGETS.includes(answer?.target) ? answer.target : fallbackRoute(text, state)
  } catch (error) {
    if (signal?.aborted) return null
    if (error?.status === 401) {
      onExpired?.()
      return null
    }
    return fallbackRoute(text, state)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

// 요소를 우클릭해 물을 때 대화에 보일 질문
const NAMES = { table: '표는', rect: '사각형은', ellipse: '원은', diamond: '마름모는', arrow: '화살표는', stroke: '그림은' }
const SHORT = 20
export function short(text) {
  const letters = [...(text ?? '').replace(/\s+/g, ' ').trim()]
  return letters.length > SHORT ? letters.slice(0, SHORT).join('') + '…' : letters.join('')
}
const subject = ({ type, text }) => (short(text) ? `‘${short(text)}’ 메모는` : `이 ${NAMES[type] ?? '메모는'}`)
export const whyQuestion = el => `${subject(el)} 왜 이렇게 됐어?`
// 지운 요소 카드(lostIdeas.js)에서 물을 때. 표와 화살표의 label은 요약이라 종류로 부른다.
export const whyDeletedQuestion = ({ type, label }) =>
  `${subject({ type, text: type === 'memo' || type === 'text' ? label : '' })} 왜 지웠어?`

// 서버가 정한 요소 번호. 아직 저장 중인 임시 ID면 null
export const elementNumber = id => (/^\d+$/.test(String(id)) ? Number(id) : null)

// 응답의 근거를 PeekSources가 받는 묶음으로 바꾼다. 근거 하나가 항목 하나다.
export const sourceGroups = (sources, describe) => [{
  id: 'ask', items: sources.map(source => ({ summary: source.label || describe(source), sources: [source] })),
}]

export function askError(error) {
  if (error?.code === 'AI_TIMEOUT') return '답을 찾는 데 너무 오래 걸려 멈췄어요. 다시 시도해 주세요.'
  if (error?.status === 401) return '로그인이 만료됐어요. 다시 로그인해 주세요.'
  if (error?.status === 403) return '이 회의에 질문할 권한이 없어요.'
  if (error?.code === 'NETWORK_ERROR') return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  return '회의 내용은 그대로 있어요. 잠시 후 다시 시도해 주세요.'
}

export const useAsk = meetingId => defineStore('peek:ask:' + meetingId, () => {
  const auth = useAuthStore()
  const peek = usePeek(meetingId)
  // [{ id, question, elementId, status: loading | done | error, answer, error }] answer는 서버 응답 그대로다
  const thread = ref([])
  const loading = computed(() => thread.value.some(item => item.status === 'loading'))
  let controller = new AbortController()
  let nextId = 1

  async function send(item) {
    const { signal } = controller
    Object.assign(item, { status: 'loading', error: '' })
    try {
      const answer = await askMeeting(auth.token, meetingId, { question: item.question, elementId: item.elementId, signal })
      if (signal.aborted) return
      if (!answer?.answer) throw new ApiError(0, 'AI_UNAVAILABLE', '')
      Object.assign(item, { status: 'done', answer })
    } catch (error) {
      if (signal.aborted) return
      if (error?.status === 401) peek.expired = true
      Object.assign(item, { status: 'error', error: askError(error) })
    }
  }

  function add(question, elementId) {
    thread.value.push({ id: nextId++, question, elementId, status: 'loading', answer: null, error: '' })
    return send(thread.value.at(-1))
  }

  // 답을 기다리는 동안에는 새 질문을 받지 않는다.
  async function ask(question) {
    const text = question.trim()
    if (text && !loading.value) await add(text, null)
  }

  // 보드에서 고른 요소의 변경 이유. 다른 답을 기다리는 중이어도 대화에 이어서 묻는다.
  const why = (elementId, displayQuestion) => add(displayQuestion, elementId)

  async function retry() {
    const failed = thread.value.findLast(item => item.status === 'error')
    if (failed) await send(failed)
  }

  watch(() => peek.visit, () => {
    controller.abort()
    controller = new AbortController()
    thread.value = []
  }, { flush: 'sync' })

  return { thread, loading, ask, why, retry }
})()
