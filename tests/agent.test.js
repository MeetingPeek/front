import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

const memory = new Map()
globalThis.sessionStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k),
}

const { agentColors, agentName, inviteLetter, isMyMessage, josa, SERVICES, stackAgents } = await import('../src/agent/agents.js')
const { useMeetingAgents } = await import('../src/agent/store.js')
const { createAgentSession } = await import('../src/agent/session.js')
const { answerLoginCheck, loggedInElsewhere } = await import('../src/agent/loginCheck.js')
const { useAuthStore } = await import('../src/auth/store.js')
const { useNotificationStore } = await import('../src/app/notifications.js')
const { authGuard } = await import('../src/auth/routes.js')
const { describer } = await import('../src/replay/meetingReplay.js')

const ME = 5
const agent = (inviteId, serviceName, extra = {}) => ({
  inviteId, ownerUserId: ME, ownerNickname: '서윤', serviceName, mode: 'API', readOnly: false, rolePrompt: null,
  status: 'JOINED', joinedAt: '2026-12-23T01:00:00Z', ...extra,
})
const chat = (seq, content, extra = {}) =>
  ({ seq, type: 'CHAT', who: ME, el: null, at: '2026-12-23T01:00:00Z', payload: { messageId: seq, content, ...extra } })

// 서버 흉내: 'METHOD /path'마다 응답 함수를 둔다.
let calls
let routes
beforeEach(() => {
  memory.clear()
  setActivePinia(createPinia())
  calls = []
  routes = {}
  globalThis.fetch = async (url, init) => {
    const { pathname, search } = new URL(url)
    const call = { route: `${init.method} ${pathname}`, search, headers: init.headers, credentials: init.credentials, body: init.body && JSON.parse(init.body) }
    calls.push(call)
    const [status, data] = await (routes[call.route] ?? (() => [404, { code: 'NOT_FOUND', message: '없어요' }]))(call)
    return new Response(status === 204 ? null : JSON.stringify(data), { status })
  }
})

// --- 표시 규칙 ---

test('내 에이전트의 말은 who가 나여도 내 메시지로 보지 않는다(왼쪽에 둔다)', () => {
  assert.equal(isMyMessage(chat(1, '내 말'), ME), true)
  assert.equal(isMyMessage(chat(2, '뮤즈 말', { agent: agent(1, '뮤즈') }), ME), false)
  assert.equal(isMyMessage({ ...chat(3, '남의 말'), who: 8 }, ME), false)
})

test('복기 타임라인도 에이전트의 말을 주인 이름으로 적지 않는다', () => {
  const { describe } = describer([], () => '서윤')
  assert.equal(describe(chat(1, '안녕', { agent: agent(1, '뮤즈') })), '서윤의 뮤즈 채팅')
  assert.equal(describe(chat(2, '안녕')), '서윤 채팅')
})

test('이름은 주인의 서비스로, 조사는 받침에 맞게 쓴다', () => {
  assert.equal(agentName(agent(1, '뮤즈')), '서윤의 뮤즈')
  assert.equal(josa('뮤즈', '을', '를'), '뮤즈를')
  assert.equal(josa('피클', '을', '를'), '피클을')
  assert.equal(josa('Kimi', '이', '가'), 'Kimi가')
})

test('아는 서비스는 색이 서로 다르고, 처음 보는 서비스도 색이 늘 같다', () => {
  assert.equal(new Set(SERVICES.map(s => agentColors(s.name)[1])).size, SERVICES.length)
  assert.deepEqual(agentColors('모아봇'), agentColors('모아봇'))
})

test('헤더에는 넷까지 모두, 더 많으면 셋과 나머지. 서로 다른 서비스가 먼저다', () => {
  const four = ['뮤즈', '뮤즈', '피클', '닷츠'].map((s, i) => agent(i, s))
  assert.deepEqual(stackAgents(four).shown.map(a => a.serviceName), ['뮤즈', '피클', '닷츠', '뮤즈'])
  assert.equal(stackAgents(four).rest.length, 0)
  const five = stackAgents([...four, agent(9, '클로드')])
  assert.deepEqual(five.shown.map(a => a.serviceName), ['뮤즈', '피클', '닷츠'])
  assert.deepEqual(five.rest.map(a => a.serviceName), ['클로드', '뮤즈'])
})

test('API 초대장의 주소에는 토큰이 없고 헤더 안내에만 한 번 있다', () => {
  const invite = agent(1, '뮤즈', { token: 'mpa_secret', rolePrompt: '예외 찾기', guideUrl: 'http://x/api/agent/guide/mpa_secret' })
  const letter = inviteLetter(invite, { meetingTitle: '첫 회의', origin: 'https://peek.test' })
  assert.match(letter, /^https:\/\/peek\.test\/api\/agent\/guide$/m)
  assert.match(letter, /^요청 헤더: X-Agent-Token: mpa_secret$/m)
  assert.equal(letter.split('mpa_secret').length, 2)
  assert.match(letter, /부탁할 일: 예외 찾기/)
})

test('웹 링크 초대장에는 서버가 준 링크를 적고, 읽기 전용이면 그렇게 부탁한다', () => {
  const invite = agent(1, '피클', { mode: 'BROWSER', readOnly: true, token: 'mpa_a', webUrl: '/agent/mpa_a' })
  const letter = inviteLetter(invite, { meetingTitle: '', origin: 'https://peek.test' })
  assert.match(letter, /^https:\/\/peek\.test\/agent\/mpa_a$/m)
  assert.match(letter, /2시간 동안은 같은 링크로 다시/)
  assert.match(letter, /외부에 노출하지 마/)
  assert.match(letter, /읽기만/)
  assert.doesNotMatch(letter, /X-Agent-Token|회의: |부탁할 일/)
})

// --- 회의의 에이전트 목록 ---

const LIST = 'GET /api/meetings/7/agents'
function openMeeting(items) {
  const auth = useAuthStore()
  auth.token = 'user-token'
  auth.user = { userId: ME, nickname: '서윤' }
  const notification = useNotificationStore()
  const topics = []
  notification.watchTopic = (destination, onMessage, onSubscribed) => {
    topics.push({ destination, onMessage, onSubscribed })
    return () => topics.pop()
  }
  routes[LIST] = () => [200, { items }]
  return { store: useMeetingAgents(7), topics, notification }
}

test('에이전트 API가 없는 서버면 입구를 숨기고 토픽도 구독하지 않는다', async () => {
  const { store, topics } = openMeeting([])
  routes[LIST] = () => [404, { code: 'NOT_FOUND', message: '없어요' }]
  await assert.rejects(store.start())
  assert.equal(store.available, false)
  assert.equal(topics.length, 0)
})

test('들어오고 나가는 알림으로 목록을 맞추고, 입장은 한 번만 알린다', async () => {
  const { store, topics, notification } = openMeeting([])
  await store.start()
  assert.equal(topics[0].destination, '/topic/meetings/7/agents')
  const { status, ...joined } = agent(1, '피클')
  topics[0].onMessage({ type: 'AGENT_JOINED', agent: joined })
  assert.equal(store.joined.length, 1)
  assert.equal(notification.toast.text, '서윤의 피클이 들어왔어요')
  const { key } = notification.toast
  topics[0].onMessage({ type: 'AGENT_JOINED', agent: joined })
  assert.equal(notification.toast.key, key)
  topics[0].onMessage({ type: 'AGENT_LEFT', inviteId: 1, reason: 'EXPIRED' })
  assert.equal(store.joined.length, 0)
  store.reset()
  assert.equal(topics.length, 0)
  notification.showToast('끝')
})

test('목록은 내 에이전트가 먼저고, 끝난 에이전트와 다른 사람의 대기 중 초대는 보이지 않는다', async () => {
  const { store } = openMeeting([
    agent(1, '뮤즈', { ownerUserId: 8 }),
    agent(2, '피클', { ownerUserId: 8, status: 'PENDING', joinedAt: null }),
    agent(3, '닷츠', { status: 'EXPIRED' }),
    agent(4, '클로드', { status: 'PENDING', joinedAt: null }),
  ])
  await store.start()
  assert.deepEqual(store.visible.map(a => a.inviteId), [4, 1])
  assert.equal(store.invited('클로드'), true)
  assert.equal(store.invited('뮤즈'), false)
})

test('초대 뒤 목록을 다시 받아도 초대장 토큰을 잃지 않고, 그사이 들어왔으면 알린다', async () => {
  const { store, notification } = openMeeting([])
  await store.start()
  const pending = agent(1, '뮤즈', { status: 'PENDING', joinedAt: null })
  routes['POST /api/meetings/7/agents'] = () => [201, { ...pending, token: 'mpa_a' }]
  await store.invite({ serviceName: '뮤즈', mode: 'API', readOnly: false, rolePrompt: null })
  routes[LIST] = () => [200, { items: [pending] }]
  await store.load()
  assert.equal(store.find(1).token, 'mpa_a')
  assert.equal(notification.toast, null)
  routes[LIST] = () => [200, { items: [agent(1, '뮤즈')] }]
  await store.load()
  assert.equal(notification.toast.text, '서윤의 뮤즈가 들어왔어요')
  notification.showToast('끝')
})

test('목록을 받는 동안 만든 초대는 옛 응답에 사라지지 않는다', async () => {
  const { store } = openMeeting([])
  await store.start()
  const pending = agent(1, '뮤즈', { status: 'PENDING', joinedAt: null })
  let release
  routes[LIST] = () => new Promise(resolve => { release = () => resolve([200, { items: [] }]) })
  const stale = store.load()
  await new Promise(resolve => setImmediate(resolve))
  routes[LIST] = () => [200, { items: [pending] }]
  routes['POST /api/meetings/7/agents'] = () => [201, { ...pending, token: 'mpa_a' }]
  await store.invite({})
  release()
  await stale
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.deepEqual(store.visible.map(a => a.inviteId), [1])
})

test('들어오지 않은 채 기한이 지난 초대는 알림이 없어도 목록에서 사라진다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-23T01:00:00Z') })
  const { store } = openMeeting([])
  await store.start()
  routes['POST /api/meetings/7/agents'] = () => [201, agent(1, '피클', {
    status: 'PENDING', joinedAt: null, mode: 'BROWSER', claimExpiresAt: '2026-12-23T03:00:00Z', expiresAt: '2026-12-23T03:00:00Z',
  })]
  await store.invite({})
  const before = calls.length
  t.mock.timers.tick(2 * 60 * 60000)
  assert.equal(calls.length, before)
  t.mock.timers.tick(1000)
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, before + 1)
  assert.equal(store.visible.length, 0)
  store.reset()
})

test('이미 끝난 초대를 취소하면 오류 없이 목록만 맞춘다', async () => {
  const { store } = openMeeting([agent(1, '뮤즈', { status: 'PENDING', joinedAt: null })])
  await store.start()
  routes['DELETE /api/meetings/7/agents/1'] = () => [409, { code: 'AGENT_INVALID_STATE', message: '처리할 수 없습니다.' }]
  await store.remove(1)
  assert.equal(store.visible.length, 0)
})

test('웹 링크로 바꾸면 새 초대로 바뀌고, 내보내면 사라진다', async () => {
  const { store } = openMeeting([agent(1, '뮤즈', { status: 'PENDING', joinedAt: null })])
  await store.start()
  routes['POST /api/meetings/7/agents/1/switch-to-browser'] = () =>
    [200, agent(2, '뮤즈', { status: 'PENDING', joinedAt: null, mode: 'BROWSER', token: 'mpa_b' })]
  await store.switchToBrowser(1)
  assert.deepEqual(store.visible.map(a => [a.inviteId, a.token]), [[2, 'mpa_b']])
  routes['DELETE /api/meetings/7/agents/2'] = () => [204]
  await store.remove(2)
  assert.equal(store.visible.length, 0)
})

// --- /agent/:token ---

test('에이전트 링크는 로그인 없이 열리고 사용자 확인도 하지 않는다', async () => {
  const auth = useAuthStore()
  auth.token = 'user-token'
  assert.equal(await authGuard({ meta: { agent: true }, fullPath: '/agent/mpa_a' }, auth), true)
  assert.equal(calls.length, 0)
})

const CLAIM = 'POST /api/agent/web/claim'
const EVENTS = 'GET /api/agent/events'
const memo = (elementId, text) => ({ elementId, type: 'MEMO', version: 0, data: { x: 0, y: 0, text } })
async function enter() {
  routes[CLAIM] = () => [200, {
    sessionToken: 'mps_a', meeting: { title: '첫 회의' }, agent: agent(1, '피클', { mode: 'BROWSER' }),
    board: { elements: [memo(31, '구글 로그인')] }, messages: [chat(2, '안녕')], latestSeq: 3,
  }]
  let claimed = 0
  const session = createAgentSession({ inviteToken: 'mpa_a', userToken: null, onClaimed: () => claimed++ })
  await session.start()
  assert.equal(claimed, 1)
  return session
}

test('사람 로그인 토큰이 있으면 입장 요청 없이 막는다', async () => {
  const session = createAgentSession({ inviteToken: 'mpa_a', userToken: 'user-token' })
  await session.start()
  assert.equal(session.state.value, 'blocked')
  assert.equal(calls.length, 0)
})

test('토큰이 없거나 끝난 링크는 닫힌 화면, 연결 문제면 다시 시도할 수 있다', async () => {
  const empty = createAgentSession({ inviteToken: '', userToken: null })
  assert.deepEqual([empty.state.value, empty.closedBy.value], ['closed', 'missing'])
  const session = createAgentSession({ inviteToken: 'mpa_a', userToken: null })
  routes[CLAIM] = () => [503, null]
  await session.start()
  assert.equal(session.state.value, 'retry')
  routes[CLAIM] = () => [410, { code: 'AGENT_CLAIM_EXPIRED', message: '입장 기한이 지났습니다.' }]
  await session.claim()
  assert.deepEqual([session.state.value, session.closedBy.value], ['closed', 'link'])
})

test('같은 링크로 다시 들어오면 새 세션으로 이어지고, 앞 세션은 401을 받고 조회를 멈춘다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = await enter()
  const second = await enter()
  assert.equal(second.state.value, 'open')
  routes[EVENTS] = () => [401, { code: 'AGENT_INVALID_TOKEN', message: '유효하지 않은 인증입니다.' }]
  await first.poll()
  assert.deepEqual([first.state.value, first.closedBy.value], ['closed', 'session'])
  second.close()
  const before = calls.length
  t.mock.timers.tick(60000)
  await first.poll()
  assert.equal(calls.length, before, '다시 입장하거나 더 묻지 않는다')
  assert.ok(calls.every(c => c.route !== 'POST /api/agent/leave'))
})

test('에이전트 요청에는 X-Agent-Token만 보내고 세션 토큰은 저장소에 남기지 않는다', async () => {
  const session = await enter()
  routes[EVENTS] = () => [200, { items: [], nextAfter: 3, hasMore: false }]
  await session.poll()
  assert.deepEqual(calls.map(c => c.headers['X-Agent-Token']), ['mpa_a', 'mps_a'])
  assert.ok(calls.every(c => !('Authorization' in c.headers) && c.credentials === 'omit'))
  assert.equal(memory.size, 0)
  session.close()
})

test('새 이벤트를 이어 받아 채팅과 보드를 맞추고 다음 순번부터 묻는다', async () => {
  const session = await enter()
  const pages = [
    { items: [{ seq: 4, type: 'ELEMENT_UPDATE', who: 8, el: 31, payload: { data: { text: '카카오 로그인' }, version: 1 }, at: '2026-12-23T01:01:00Z' }], nextAfter: 4, hasMore: true },
    { items: [chat(5, '바꿨어요')], nextAfter: 5, hasMore: false },
  ]
  routes[EVENTS] = () => [200, pages.shift()]
  await session.poll()
  assert.deepEqual(session.boardTexts.value, ['카카오 로그인'])
  assert.deepEqual(session.messages.value.map(m => m.payload.content), ['안녕', '바꿨어요'])
  assert.deepEqual(calls.slice(1).map(c => new URLSearchParams(c.search).get('after')), ['3', '4'])
  session.close()
})

test('나가면 응답을 기다리지 않고 닫히고 대화가 사라진다. 늦은 조회도 되살리지 않는다', async () => {
  const session = await enter()
  let release
  routes[EVENTS] = () => new Promise(resolve => { release = () => resolve([200, { items: [chat(4, '늦은 말')], nextAfter: 4, hasMore: false }]) })
  routes['POST /api/agent/leave'] = () => [204]
  const polling = session.poll()
  await new Promise(resolve => setImmediate(resolve))
  const leaving = session.leave()
  assert.deepEqual([session.state.value, session.closedBy.value], ['closed', 'left'])
  release()
  await Promise.all([polling, leaving])
  assert.equal(session.messages.value.length, 0)
  assert.deepEqual(session.boardTexts.value, [])
  assert.equal(calls.at(-1).headers['X-Agent-Token'], 'mps_a')
})

test('내보내졌거나 만료되면 닫고, 잠깐 끊기면 화면을 두고 다시 묻는다', async () => {
  const session = await enter()
  routes[EVENTS] = () => [502, null]
  await session.poll()
  assert.equal(session.state.value, 'open')
  assert.equal(session.connected.value, false)
  routes[EVENTS] = () => [401, { code: 'AGENT_INVALID_TOKEN', message: '끝났어요' }]
  await session.poll()
  assert.equal(session.state.value, 'closed')
  assert.equal(session.info.value, null)
})

test('전송 결과를 모르면 같은 ID로 다시 보내 두 번 올라가지 않게 한다', async () => {
  const session = await enter()
  routes[EVENTS] = () => [200, { items: [], nextAfter: 3, hasMore: false }]
  routes['POST /api/agent/messages'] = () => [502, null]
  assert.equal(await session.send(' 제안이요 '), false)
  assert.ok(session.sendError.value)
  routes['POST /api/agent/messages'] = () => [201, {}]
  assert.equal(await session.send('제안이요'), true)
  const sent = calls.filter(c => c.body).map(c => c.body)
  assert.equal(sent[0].content, '제안이요')
  assert.equal(sent[0].clientMessageId, sent[1].clientMessageId)
  session.close()
})

test('다른 탭에 사람이 로그인해 있으면 입장 요청 없이 막는다', async t => {
  let loggedIn = false
  t.after(answerLoginCheck(() => loggedIn))
  assert.equal(await loggedInElsewhere(50), false)
  loggedIn = true
  const session = createAgentSession({ inviteToken: 'mpa_a', userToken: null, humanElsewhere: () => loggedInElsewhere(1000) })
  await session.start()
  assert.equal(session.state.value, 'blocked')
  assert.equal(calls.length, 0)
})

test('전송이 403이면 읽기 전용은 안내하고, 주인이 회의에서 빠졌으면 닫는다', async () => {
  const session = await enter()
  routes['POST /api/agent/messages'] = () => [403, { code: 'AGENT_READ_ONLY', message: '읽기 전용 초대입니다.' }]
  await session.send('안녕')
  assert.equal(session.state.value, 'open')
  assert.equal(session.sendError.value, '읽기 전용 초대입니다.')
  routes['POST /api/agent/messages'] = () => [403, { code: 'AGENT_FORBIDDEN', message: '권한이 없습니다.' }]
  await session.send('안녕')
  assert.equal(session.state.value, 'closed')
})
