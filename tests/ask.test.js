import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { useAuthStore } = await import('../src/auth/store.js')
const { tourEntries, usePeek } = await import('../src/peek/store.js')
const { commandView, elementNumber, sourceGroups, useAsk, whyDeletedQuestion, whyQuestion } = await import('../src/peek/ask.js')

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const reply = (status, answer, sources = []) => json({ answer, status, untilSeq: 9, limited: false, sources })
const settle = () => new Promise(r => setImmediate(r))

function setup(respond) {
  setActivePinia(createPinia())
  useAuthStore().setToken('jwt')
  const server = { respond, calls: [] }
  globalThis.fetch = async (url, options) => {
    server.calls.push({ path: new URL(url).pathname, method: options.method, body: JSON.parse(options.body), signal: options.signal })
    return server.respond()
  }
  return { server, peek: usePeek(7), ask: useAsk(7) }
}

test('명확한 실행 명령만 해당 화면으로 옮긴다', () => {
  const cases = {
    'catch-up': ['캐치업', '캐치업 해줘', '놓친 내용 요약해줘', '못 본 거 알려줘'],
    minutes: ['30초 회의록 만들어줘', '할 일 뽑아줘', '할일 정리', '회의록 작성 부탁해요', '회의록 좀 만들어 줘.'],
    decisions: ['결정과 이슈 정리해줘', '미해결 이슈 나눠줘', '결정 정리 좀 해줘'],
  }
  for (const [view, texts] of Object.entries(cases)) for (const text of texts) assert.equal(commandView(text), view, text)
})

test('질문이나 애매한 말은 화면을 옮기지 않는다', () => {
  for (const text of [
    '카카오 로그인은 왜 빠졌어?', '회의록에 카카오 얘기 있었어?', '회의록에 카카오 얘기 있었어', '로그인 결정 이유가 뭐야?',
    '할 일 정리는 누가 하기로 했지', '놓친 메모 언제 지웠어', '결정은 어떻게 정리됐어', '이슈 정리했어', '못 본 메모 지웠나요',
    '회의록', '결정된 색상 알려줘', '회의록에 정리한 카카오 얘기 찾아줘', '카카오 로그인 알려줘',
  ]) assert.equal(commandView(text), null, text)
})

test('일반 질문은 elementId 없이 보내고 답과 근거를 대화에 쌓는다', async () => {
  const sources = [{ seq: 3, label: '지호: 이번에는 빼죠' }, { seq: 4, label: '' }]
  const { server, ask } = setup(() => reply('ANSWERED', '일정 때문이에요.', sources))
  await ask.ask('  왜 빠졌어?  ')
  await ask.ask('   ')
  assert.equal(server.calls.length, 1)
  const { path, method, body } = server.calls[0]
  assert.deepEqual([path, method, body], ['/api/meetings/7/ask', 'POST', { question: '왜 빠졌어?', elementId: null }])
  assert.equal(ask.thread[0].status, 'done')
  const groups = sourceGroups(ask.thread[0].answer.sources, source => '기록 ' + source.seq)
  assert.deepEqual(tourEntries(groups), [{ text: '지호: 이번에는 빼죠', seq: 3 }, { text: '기록 4', seq: 4 }])
})

test('변경 이유는 요소 번호와 함께 묻고, 못 찾은 답도 정상 답변으로 둔다', async () => {
  const { server, ask } = setup(() => reply('HISTORY_ONLY', '바뀐 기록은 이래요.', [{ seq: 2, label: '메모 추가' }]))
  await ask.why(12, '이 표는 왜 이렇게 됐어?')
  assert.deepEqual(server.calls[0].body, { question: '이 표는 왜 이렇게 됐어?', elementId: 12 })
  server.respond = () => reply('NOT_FOUND', '찾지 못했어요.')
  await ask.ask('점심 메뉴는?')
  assert.deepEqual(ask.thread.map(item => [item.status, item.answer.status]), [['done', 'HISTORY_ONLY'], ['done', 'NOT_FOUND']])
})

test('답을 기다리는 동안 새 질문은 막고 보드에서 물은 이유는 이어서 보낸다', async () => {
  const answers = []
  const { server, ask } = setup(() => new Promise(r => answers.push(r)))
  const first = ask.ask('첫 질문')
  await ask.ask('두 번째 질문')
  const second = ask.why(3, '이 원은 왜 이렇게 됐어?')
  assert.equal(server.calls.length, 2)
  answers[1](reply('ANSWERED', '둘'))
  await second
  assert.equal(ask.loading, true)
  answers[0](reply('ANSWERED', '하나'))
  await first
  assert.equal(ask.loading, false)
  assert.deepEqual(ask.thread.map(item => item.answer.answer), ['하나', '둘'])
})

test('실패하면 문구를 남기고 같은 질문을 그 자리에서 다시 보낸다', async () => {
  const { server, ask } = setup(() => json({ code: 'AI_TIMEOUT', message: '' }, 504))
  await ask.why(12, '이 표는 왜 이렇게 됐어?')
  assert.equal(ask.thread[0].status, 'error')
  assert.match(ask.thread[0].error, /오래 걸려/)
  server.respond = () => { throw new TypeError('끊김') }
  await ask.retry()
  assert.match(ask.thread[0].error, /연결할 수 없어요/)
  server.respond = () => reply('ANSWERED', '답')
  await ask.retry()
  assert.equal(ask.thread.length, 1)
  assert.deepEqual([ask.thread[0].status, ask.thread[0].error], ['done', ''])
  assert.deepEqual(server.calls[2].body, server.calls[0].body)
})

test('401이면 로그인 만료로 알린다', async () => {
  const { peek, ask } = setup(() => json({ code: 'UNAUTHORIZED', message: '' }, 401))
  await ask.ask('질문')
  assert.equal(peek.expired, true)
})

test('회의를 나가면 대화를 비우고 요청을 끊어 늦은 응답을 버린다', async () => {
  let answer
  const { server, peek, ask } = setup(() => new Promise(r => { answer = r }))
  const running = ask.ask('질문')
  await settle()
  peek.leave()
  assert.equal(server.calls[0].signal.aborted, true)
  assert.equal(ask.thread.length, 0)
  answer(json({ code: 'UNAUTHORIZED', message: '' }, 401))
  await running
  assert.deepEqual([ask.thread.length, ask.loading, peek.expired], [0, false, false])
  server.respond = () => reply('ANSWERED', '답')
  await ask.ask('새 회의 질문')
  assert.equal(ask.thread[0].status, 'done')
})

test('요소 종류와 내용에 맞는 질문을 만들고 임시 ID는 번호로 보지 않는다', () => {
  assert.equal(whyQuestion({ type: 'memo', text: '카카오\n 로그인' }), '‘카카오 로그인’ 메모는 왜 이렇게 됐어?')
  assert.equal(whyQuestion({ type: 'text', text: '가'.repeat(30) }), `‘${'가'.repeat(20)}…’ 메모는 왜 이렇게 됐어?`)
  assert.equal(whyQuestion({ type: 'memo', text: ' ' }), '이 메모는 왜 이렇게 됐어?')
  assert.equal(whyQuestion({ type: 'table' }), '이 표는 왜 이렇게 됐어?')
  assert.equal(elementNumber('42'), 42)
  assert.equal(elementNumber('3f2a1b4c-0000-4000-8000-000000000000'), null)
})

test('지운 목록 전체를 달라는 말만 버린 아이디어 화면으로 옮긴다', () => {
  for (const text of [
    '버린 아이디어 찾아줘', '아까 버린 거 보여줘', '지운 메모 찾아줘', '삭제한 아이디어 목록', '아까 버린 아이디어 찾아줘',
    '이 회의에서 지운 것들 다 보여 줘.', '버린 아이디어',
  ]) assert.equal(commandView(text), 'lost-ideas', text)
  for (const text of [
    '로그인 관련해서 버린 거 찾아줘', '카카오 지운 메모 찾아줘', '아까 뭐 지웠어?', '지운 메모 중에 카카오 찾아줘', '지호가 지운 메모 보여줘',
    '버린 아이디어 있어?', '지운 메모 왜 지웠는지 알려줘',
  ]) assert.equal(commandView(text), null, text)
})

test('지운 이유 질문은 글이 있으면 글로, 표와 화살표는 종류로 부른다', () => {
  assert.equal(whyDeletedQuestion({ type: 'memo', label: '카카오 로그인' }), '‘카카오 로그인’ 메모는 왜 지웠어?')
  assert.equal(whyDeletedQuestion({ type: 'table', label: '이름 · 지호' }), '이 표는 왜 지웠어?')
})
