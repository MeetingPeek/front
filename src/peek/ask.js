// 피크에게 묻기. 회의 질문과 "왜 이렇게 됐어?"(요소 변경 이유)를 같은 대화에 쌓는다.
// 대화는 회의에 있는 동안 이 브라우저에만 둔다. 서버에 저장하거나 다른 참여자에게 보내지 않는다.
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { ApiError } from '../http.js'
import { askMeeting } from './api.js'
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
