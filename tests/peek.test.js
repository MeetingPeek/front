import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { useAuthStore } = await import('../src/auth/store.js')
const { useMeetingReplay } = await import('../src/replay/meetingReplay.js')
const { ApiError, streamRequest } = await import('../src/http.js')
const { SAVE_DELAY, SAVE_WAIT, seenSaved, tourEntries, usePeek } = await import('../src/peek/store.js')
const { groupItems, useCatchUp } = await import('../src/peek/catchUp.js')
const { summaryText, useMeetingSummary } = await import('../src/peek/meetingSummary.js')

const chat = (seq, who) => ({ seq, type: 'CHAT', who, el: null, payload: { messageId: seq, content: '말 ' + seq }, at: '2026-12-22T09:00:00Z' })
const EVENTS = [chat(1, 8), chat(2, 5), chat(3, 8), chat(4, 5), chat(5, 8)]
const item = (category, summary, ...seqs) => ({ category, summary, sources: seqs.map(seq => ({ seq })) })
const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
const sse = (...chunks) => new Response(new ReadableStream({
  start(c) {
    for (const x of chunks) c.enqueue(typeof x === 'string' ? new TextEncoder().encode(x) : x)
    c.close()
  },
}), { headers: { 'content-type': 'text/event-stream;charset=UTF-8' } })
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)) }

function setup({ lastRead = 2, catchUp } = {}) {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.setToken('jwt')
  auth.user = { userId: 5 }
  const server = { lastRead, catchUp: catchUp ?? (() => sse(frame('done', { untilSeq: 5 }))), summaries: [], saves: [] }
  globalThis.fetch = async (url, options) => {
    const { pathname } = new URL(url)
    if (pathname.endsWith('/events')) return json({ items: EVENTS, nextAfter: 5, hasMore: false })
    if (pathname.endsWith('/catch-up')) {
      server.summaries.push(JSON.parse(options.body).afterSeq)
      return server.catchUp(options)
    }
    if (options.method === 'PUT') {
      server.saves.push(JSON.parse(options.body).seq)
      await server.holdSave
      return new Response(null, { status: 204 })
    }
    return server.lastRead === null ? json({ code: 'NOT_FOUND', message: '' }, 404) : json({ seq: server.lastRead })
  }
  return { server, replay: useMeetingReplay(7), peek: usePeek(7), catchUp: useCatchUp(7) }
}
async function entered(options) {
  const s = setup(options)
  await Promise.all([s.peek.enter(), s.replay.load()])
  return s
}
async function collect(response) {
  globalThis.fetch = async () => response
  const list = []
  for await (const e of streamRequest('/x', { body: {} })) list.push(e)
  return list
}

test('SSE는 한글과 줄이 조각 중간에서 끊겨도 순서대로 읽는다', async () => {
  const bytes = new TextEncoder().encode((': 연결\n\n' + frame('item', { summary: '가입 화면' }) + frame('done', { untilSeq: 3 })).replaceAll('\n', '\r\n'))
  const list = await collect(sse(...Array.from(bytes, b => Uint8Array.of(b))))
  assert.deepEqual(list, [{ event: 'item', data: { summary: '가입 화면' } }, { event: 'done', data: { untilSeq: 3 } }])
})

test('시작 전 JSON 오류, 중간 error 이벤트, SSE가 아닌 응답은 ApiError다', async () => {
  await assert.rejects(collect(json({ code: 'AI_TIMEOUT', message: '초과' }, 504)), e => e instanceof ApiError && e.status === 504 && e.code === 'AI_TIMEOUT')
  await assert.rejects(collect(sse(frame('error', { code: 'AI_UNAVAILABLE', message: '실패' }))), e => e instanceof ApiError && e.code === 'AI_UNAVAILABLE')
  await assert.rejects(collect(json({})), ApiError)
})

test('결정·회의록 화면을 열면 정리를 요청하고, 다시 열 때 편집 중인 초안을 유지한다', async () => {
  setup()
  const summary = useMeetingSummary(7)
  let calls = 0
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/meetings/7/summary')
    assert.equal(options.method, 'POST')
    calls += 1
    return json({ decisions: [item('DECISION', '배포 결정', 1)], issues: [] })
  }

  const initial = summary.show()
  assert.equal(summary.loading, true)
  await Promise.all([initial, summary.show()])
  assert.equal(calls, 1)

  summary.drafts.decisions.decisions[0].summary = '수정한 배포 결정'
  await summary.show()
  assert.equal(calls, 1)
  assert.equal(summary.drafts.decisions.decisions[0].summary, '수정한 배포 결정')
  assert.equal(summary.drafts.minutes.decisions[0].summary, '배포 결정')
})

test('할 일과 참여자가 없는 응답도 회의록 글로 만든다', () => {
  const result = { decisions: [item('DECISION', '배포 결정', 1)], issues: [] }
  assert.equal(summaryText(result, true), '30초 회의록\n\n결정 사항\n- 배포 결정')
  assert.equal(summaryText({ decisions: [], issues: [] }, true), '')
})

test('못 본 변경은 들어온 순간까지, 내 변경을 빼고 센다', async () => {
  const { peek, replay } = await entered()
  assert.deepEqual(peek.missed.map(e => e.seq), [3, 5])
  replay.ingest([chat(6, 8)])
  assert.equal(peek.missed.length, 2)
  assert.equal(peek.calling, true)
  peek.show()
  peek.close()
  assert.equal(peek.calling, false)
})

test('본 위치는 기준을 읽은 뒤 실시간 보드에서만 저장하고 기준은 그대로 둔다', async () => {
  const { server, peek, replay } = await entered()
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    await replay.open(3)
    peek.markSeen()
    mock.timers.tick(SAVE_DELAY)
    assert.deepEqual(server.saves, [])
    replay.goLive()
    peek.markSeen()
    await replay.open(3)
    replay.ingest([chat(6, 8)]) // 과거를 보는 동안 온 변경은 본 것으로 치지 않는다
    mock.timers.tick(SAVE_DELAY)
    assert.deepEqual(server.saves, [5])
    assert.equal(peek.base, 2)
  } finally { mock.timers.reset() }
})

test('기준을 읽지 못하면 본 위치를 저장하지 않는다', async () => {
  const { server, peek } = await entered({ lastRead: null })
  peek.markSeen()
  peek.leave()
  assert.deepEqual(server.saves, [])
})

test('나갈 때 미뤄 둔 본 위치를 저장하고 비운다', async () => {
  const { server, peek } = await entered()
  peek.markSeen()
  peek.leave()
  assert.deepEqual(server.saves, [5])
  assert.equal(peek.base, null)
})

test('회의에서 나온 직후 목록은 본 위치 저장이 끝난 뒤에 받는다', async () => {
  const { server, peek } = await entered()
  let release
  server.holdSave = new Promise(r => { release = r })
  peek.markSeen()
  peek.leave()
  let ready = false
  const waiting = seenSaved().then(() => { ready = true })
  await settle()
  assert.equal(ready, false)
  release()
  await waiting
  await seenSaved() // 남은 저장이 없으면 바로 끝난다
})

test('본 위치 저장이 끝나지 않아도 목록은 정해진 시간 뒤에 받는다', async () => {
  const { server, peek } = await entered()
  let release
  server.holdSave = new Promise(r => { release = r })
  peek.markSeen()
  peek.leave()
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const waiting = seenSaved()
    mock.timers.tick(SAVE_WAIT)
    await waiting
  } finally { mock.timers.reset() }
  release()
  await seenSaved()
})

test('새 내용이 없으면 AI를 부르지 않는다', async () => {
  const { server, catchUp } = await entered({ lastRead: 5 })
  await catchUp.show()
  assert.equal(catchUp.result.status, 'done')
  assert.deepEqual(server.summaries, [])
})

test('요약은 범위별로 보관하고 근거를 보고 돌아와도 다시 부르지 않는다', async () => {
  const { server, peek, replay, catchUp } = await entered({
    catchUp: () => sse(frame('headline', { headline: '구글로 시작해요' }), frame('item', item('OPEN', '만료 시간', 5)), frame('item', item('DECISION', '구글만', 3, 4)), frame('done', { untilSeq: 5 })),
  })
  peek.show('catch-up')
  await catchUp.show()
  assert.deepEqual(catchUp.groups.map(g => g.id), ['DECISION', 'OPEN'])
  const entries = tourEntries(catchUp.groups)
  assert.deepEqual(entries.map(e => e.seq), [3, 4, 5])
  peek.startTour(entries, 1)
  assert.equal(replay.past, 4)
  assert.equal(peek.open, false)
  peek.moveTour(1)
  assert.equal(replay.past, 5)
  peek.moveTour(1) // 끝이면 그대로
  assert.equal(peek.tour.index, 2)
  peek.backToList()
  await catchUp.show()
  assert.equal(replay.active, false)
  assert.equal(peek.view, 'catch-up')
  assert.equal(catchUp.result.items.length, 2)
  assert.equal(catchUp.result.headline, '구글로 시작해요')
  await catchUp.show('all')
  await catchUp.show('seen')
  assert.deepEqual(server.summaries, [2, 0])
})

test('현재로 돌아가면 근거 띠도 닫힌다', async () => {
  const { peek, replay } = await entered()
  peek.startTour([{ text: '근거', seq: 3 }])
  await settle()
  replay.goLive()
  await settle()
  assert.equal(peek.tour, null)
})

test('중간에 실패하면 받은 항목을 남기고, 다시 시도하면 새로 받는다', async () => {
  const { server, catchUp } = await entered({ catchUp: () => sse(frame('item', item('CHANGE', '메모', 3))) }) // done 없이 끊김
  await catchUp.show()
  assert.equal(catchUp.result.status, 'error')
  assert.equal(catchUp.result.items.length, 1)
  server.catchUp = () => sse(frame('item', item('CHANGE', '메모', 3)), frame('done', { untilSeq: 5 }))
  await catchUp.run()
  assert.equal(catchUp.result.status, 'done')
  assert.equal(catchUp.result.items.length, 1)
})

test('요약 뒤 새 이벤트가 오면 다시 요약할 수 있다', async () => {
  const { catchUp, replay } = await entered()
  await catchUp.show()
  assert.equal(catchUp.stale, false)
  replay.ingest([chat(6, 8)])
  assert.equal(catchUp.stale, true)
})

test('회의를 나가면 요청을 끊고 늦은 응답을 버린다', async () => {
  let signal, answer
  const { peek, catchUp } = await entered({ catchUp: o => { signal = o.signal; return new Promise(r => { answer = r }) } })
  const running = catchUp.show()
  await settle()
  peek.leave()
  assert.equal(signal.aborted, true)
  answer(sse(frame('item', item('CHANGE', '늦음', 3)), frame('done', { untilSeq: 5 })))
  await running
  assert.deepEqual([catchUp.result.status, catchUp.result.items.length], ['idle', 0])
})

test('요약 중 401이면 로그인 만료로 알린다', async () => {
  const { peek, catchUp } = await entered({ catchUp: () => json({ code: 'UNAUTHORIZED', message: '' }, 401) })
  await catchUp.show()
  assert.equal(peek.expired, true)
})

test('모르는 분류는 나눈 이야기로 묶는다', () => {
  assert.deepEqual(groupItems([item('NEW', '새 분류', 1)]).map(g => g.id), ['DISCUSSION'])
})
