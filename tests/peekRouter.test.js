import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { fallbackRoute, fastRoute, routeInput } = await import('../src/peek/ask.js')

const SCREENSHOT = '지금 있는 메모 없애고 30초 회의록을 캔버스에다가 이해 잘 되게 보여줄 수 있어?'
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const routed = (texts, state, expected) => { for (const text of texts) assert.equal(fastRoute(text, state), expected, text) }
function server(respond) {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ path: new URL(url).pathname, method: options.method, body: JSON.parse(options.body), signal: options.signal })
    return respond(options.signal)
  }
  return calls
}
const state = { hasDrafts: false, hasRecentCommit: false, view: 'home' }

test('명확한 명령과 단순 질문은 바로 고른다', () => {
  routed(['캐치업 해줘', '못 본 거 알려줘'], {}, 'catch-up')
  routed(['30초 회의록 만들어줘', '할 일 뽑아줘'], {}, 'minutes')
  routed(['결정과 이슈 정리해줘'], {}, 'decisions')
  routed(['버린 아이디어 찾아줘', '아까 버린 거 보여줘'], {}, 'lost-ideas')
  routed(['보드에 정리해줘', '회의록을 캔버스에 그려줘'], {}, 'board-plan')
  routed(['방금 넣은 거 되돌려줘'], { hasRecentCommit: true }, 'board-plan')
  routed(['점심 메뉴는 뭐로 정했어?', '카카오 로그인은 왜 빠졌어?', '카카오 로그인 알려줘', '배포 날짜'], {}, 'ask')
})

test('초안이 떠 있으면 짧은 대답과 고치는 말은 초안으로, 단순 질문은 묻기로 바로 보낸다', () => {
  routed(['응', '좋아 넣어줘', '취소', '초록색으로 바꿔줘'], { hasDrafts: true, view: 'ask' }, 'board-plan')
  routed(['카카오 로그인은 왜 빠졌어?'], { hasDrafts: true, view: 'board-plan' }, 'ask')
  routed(['담당자도 같이 적어줘', '담당자도 같이'], { hasDrafts: true, view: 'ask' }, null)
})

test('기능 이름이 섞인 구어체는 서버에 묻는다', () => {
  routed([SCREENSHOT, '캔버스에다가 이해 잘 되게 보여줄 수 있어?', '아까 자리 비운 동안 뭐가 바뀌었는지 훑어줘', '방금 한 얘기 캔버스에 깔아줄래?',
    '아까 지운 것들 쭉 보여줘', '그래서 결정된 게 뭐야?', '캐치업을 캔버스에 보여줘', '한눈에 들어오게 그려줘', '방금 넣은 거 되돌려줘'], {}, null)
})

test('확실한 말은 서버를 부르지 않고, 애매한 말은 상태와 함께 물어 그 답을 따른다', async () => {
  const calls = server(() => json({ target: 'board-plan' }))
  assert.equal(await routeInput('jwt', 7, '캐치업 해줘', state), 'catch-up')
  assert.equal(calls.length, 0)
  assert.equal(await routeInput('jwt', 7, SCREENSHOT, { ...state, view: 'ask' }), 'board-plan')
  assert.deepEqual([calls[0].path, calls[0].method, calls[0].body],
    ['/api/meetings/7/peek-route', 'POST', { text: SCREENSHOT, hasDrafts: false, hasRecentCommit: false, view: 'ask' }])
})

test('서버가 실패하거나 늦거나 모르는 곳을 답하면 규칙으로 고른다', async () => {
  const text = '캐치업을 캔버스에 보여줘'
  assert.equal(fallbackRoute(text, state), 'catch-up')
  assert.equal(fallbackRoute(SCREENSHOT, state), 'ask')
  const hang = signal => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  for (const respond of [() => json({ code: 'AI_UNAVAILABLE' }, 502), () => json({ code: 'AI_TIMEOUT' }, 504), () => json({ code: 'NOT_FOUND' }, 404),
    () => { throw new TypeError('끊김') }, () => json({ target: 'unknown' }), () => json(null), hang]) {
    server(respond)
    assert.equal(await routeInput('jwt', 7, text, state, { timeout: 20 }), 'catch-up')
  }
})

test('로그인이 만료됐거나 회의를 떠났으면 아무 곳으로도 보내지 않는다', async () => {
  let expired = 0
  server(() => json({ code: 'UNAUTHORIZED' }, 401))
  assert.equal(await routeInput('jwt', 7, SCREENSHOT, state, { onExpired: () => { expired += 1 } }), null)
  assert.equal(expired, 1)
  let answer
  const calls = server(() => new Promise(r => { answer = r }))
  const leaving = new AbortController()
  const running = routeInput('jwt', 7, SCREENSHOT, state, { signal: leaving.signal })
  leaving.abort()
  assert.equal(calls[0].signal.aborted, true)
  answer(json({ target: 'board-plan' }))
  assert.equal(await running, null)
})
