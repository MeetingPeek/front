import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { useAuthStore } = await import('../src/auth/store.js')
const { usePeek } = await import('../src/peek/store.js')
const { toBoardPlan } = await import('../src/peek/ask.js')
const { DRAFT_GAP, SHIFT_STEP, draftArrow, draftElement, layoutDrafts, overlaps, sizeDraft, useBoardPlan } = await import('../src/peek/boardPlan.js')
const { applyOp, arrowFromPoints } = await import('../src/canvas/ops.js')
const { followLinks } = await import('../src/canvas/links.js')
const { TABLE_CELL_MIN } = await import('../src/canvas/schema.js')

const memo = (draftId, text = '정해진 것\n· 구글 로그인', more = {}) =>
  ({ draftId, type: 'memo', title: text.split('\n')[0], text, fill: 'green', cells: null, keepPosition: false, ...more })
const table = (draftId, more = {}) => ({ draftId, type: 'table', title: '할 일', text: '', fill: 'white', keepPosition: false,
  cells: [['항목', '담당자', '상태'], ['로그인 화면을 구현하고 오류 문구까지 모두 정리해서 팀에 공유하기', '성민', '']], ...more })
const answer = (action, more = {}) => ({ action, reply: '답', layout: 'horizontal', placement: { mode: 'empty' }, drafts: [], arrows: [], sources: [], ...more })
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const at = ({ x, y }) => [x, y]

// --- 배치 ---

test('빈 보드에서는 화면 가운데에 가로, 세로, 격자로 겹치지 않게 놓는다', () => {
  const incoming = [memo('d1'), memo('d2', '할 일\n· 하나\n· 둘\n· 셋\n· 넷'), table('d3')]
  for (const layout of ['horizontal', 'vertical', 'grid']) {
    const cards = layoutDrafts({ incoming, layout, center: { x: 1000, y: 500 } })
    cards.forEach((a, i) => cards.slice(i + 1).forEach(b => assert.equal(overlaps(a, b), false, layout)))
    const left = Math.min(...cards.map(c => c.x)), right = Math.max(...cards.map(c => c.x + c.width))
    assert.ok(Math.abs((left + right) / 2 - 1000) <= 1, layout)
  }
  const row = layoutDrafts({ incoming, layout: 'horizontal' })
  assert.deepEqual([row[1].x - row[0].x - row[0].width, row[1].y], [DRAFT_GAP, row[0].y])
  const column = layoutDrafts({ incoming, layout: 'vertical' })
  assert.deepEqual([column[1].y - column[0].y - column[0].height, column[1].x], [DRAFT_GAP, column[0].x])
})

test('화면 가운데가 차 있으면 보드 내용 오른쪽으로 비켜 놓는다', () => {
  const elements = [{ id: '1', x: -300, y: -200, width: 600, height: 400 }, { id: '2', x: 500, y: 100, width: 100, height: 100 }]
  const [card] = layoutDrafts({ incoming: [memo('d1')], elements })
  assert.deepEqual(at(card), [600 + DRAFT_GAP, -200])
})

test('사용자가 옮긴 초안은 그 자리에 두고 새 초안은 그 옆 빈 곳에 놓는다', () => {
  const current = layoutDrafts({ incoming: [memo('d1')] }).map(d => ({ ...d, x: 777, y: 333 }))
  const elements = [{ id: '1', x: 1080, y: 300, width: 100, height: 100 }]
  const [kept, added] = layoutDrafts({ incoming: [memo('d1', '고친 말', { keepPosition: true, fill: 'pink' }), table('d2')], current, elements })
  assert.deepEqual([kept.x, kept.y, kept.text, kept.fill], [777, 333, '고친 말', 'pink'])
  assert.ok(!overlaps(added, kept) && !overlaps(added, elements[0]))
  assert.equal('keepPosition' in kept, false)
  // keep이면 keepPosition이 빠졌어도 그대로 두고, 모르는 초안의 keepPosition은 믿지 않는다.
  assert.deepEqual(at(layoutDrafts({ incoming: [memo('d1')], current, placement: { mode: 'keep' } })[0]), [777, 333])
  assert.ok(Number.isFinite(layoutDrafts({ incoming: [memo('d9', '새것', { keepPosition: true })] })[0].x))
})

test('고른 요소의 네 방향 옆에 두고, 막혀 있으면 같은 방향으로 더 비킨다', () => {
  const target = { id: '12', x: 0, y: 0, width: 200, height: 100 }
  const place = (side, elements = [target]) =>
    layoutDrafts({ incoming: [memo('d1')], elements, placement: { mode: 'relative_to_element', targetElementId: 12, side } })[0]
  const { width, height } = place('right')
  assert.deepEqual(at(place('right')), [200 + DRAFT_GAP, 0])
  assert.deepEqual(at(place('left')), [-DRAFT_GAP - width, 0])
  assert.deepEqual(at(place('bottom')), [0, 100 + DRAFT_GAP])
  assert.deepEqual(at(place('top')), [0, -DRAFT_GAP - height])
  const blocked = [target, { id: '13', x: 250, y: 0, width: 100, height: 50 }, { id: '14', x: 400, y: 0, width: 100, height: 50 }]
  assert.deepEqual(at(place('right', blocked)), [500 + DRAFT_GAP, 0])
})

test('전체 이동은 서로의 간격을 지키며 옮긴다', () => {
  const incoming = [memo('d1'), memo('d2')]
  const current = layoutDrafts({ incoming }).map((d, i) => ({ ...d, x: i * 400, y: i * 50 }))
  const moved = layoutDrafts({ incoming, current, placement: { mode: 'shift', dx: 1, dy: -2 } })
  assert.deepEqual(moved.map(at), [[SHIFT_STEP, -2 * SHIFT_STEP], [400 + SHIFT_STEP, 50 - 2 * SHIFT_STEP]])
})

test('표는 칸 최소 크기를 지키고, 초안은 모두 실제 요소로 만들 수 있다', () => {
  const sized = sizeDraft(table('d1'))
  assert.deepEqual([sized.columnWidths.length, sized.rowHeights.length], [3, 2])
  assert.ok(sized.columnWidths.every(w => w >= TABLE_CELL_MIN.width) && sized.rowHeights.every(h => h >= TABLE_CELL_MIN.height))
  assert.equal(sized.width, sized.columnWidths.reduce((a, b) => a + b))
  assert.equal(sized.height, sized.rowHeights.reduce((a, b) => a + b))
  assert.ok(sized.rowHeights[1] > sized.rowHeights[0])
  const state = { elements: {}, order: [] }
  const drafts = layoutDrafts({ incoming: [memo('m'), memo('t', '글', { type: 'text' }), table('b')] })
  for (const draft of drafts) applyOp(state, { kind: 'create', element: { ...draftElement(draft), id: draft.draftId } })
  assert.deepEqual([state.elements.m.fill, state.elements.t.text, state.elements.b.cells[0][0]], ['green', '글', '항목'])
})

test('화살표는 마주 보는 변 가운데를 잇고, 표에 붙어도 옮기면 따라간다', () => {
  const a = { x: 0, y: 0, width: 100, height: 60 }
  const link = (x, y) => { const { from, to } = draftArrow(a, { x, y, width: 100, height: 60 }); return [from.link, to.link] }
  assert.deepEqual(link(200, 0), [{ x: 1, y: 0.5 }, { x: 0, y: 0.5 }])
  assert.deepEqual(link(-200, 0), [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }])
  assert.deepEqual(link(0, 200), [{ x: 0.5, y: 1 }, { x: 0.5, y: 0 }])
  assert.deepEqual(link(0, -200), [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }])
  const arrow = { ...arrowFromPoints('a', [0, 0], [200, 30]), startLink: null, endLink: { elementId: 't', x: 0, y: 0.5 } }
  const [, moved] = followLinks([{ id: 't', type: 'table', x: 300, y: 100, width: 100, height: 60 }, arrow])
  assert.deepEqual([moved.x + moved.points[1][0], moved.y + moved.points[1][1]], [300, 130])
})

// --- 상태 ---

function setup(respond = () => json(answer('UPDATE_DRAFT', { drafts: [memo('d1'), table('d2')], arrows: [{ fromDraftId: 'd1', toDraftId: 'd2' }] }))) {
  setActivePinia(createPinia())
  useAuthStore().setToken('jwt')
  const server = { respond, calls: [] }
  globalThis.fetch = async (url, options) => {
    server.calls.push({ path: new URL(url).pathname, method: options.method, body: JSON.parse(options.body), signal: options.signal })
    return server.respond()
  }
  const board = {
    online: true, commits: [], undone: [], focused: 0, result: { removed: 3, kept: 0 },
    getBoardSnapshot: () => ({ elements: [], center: { x: 0, y: 0 } }),
    commitDrafts(drafts, arrows) {
      if (!board.online) return null
      board.commits.push(structuredClone({ drafts: JSON.parse(JSON.stringify(drafts)), arrows: JSON.parse(JSON.stringify(arrows)) }))
      return ['e1', 'e2', 'a1']
    },
    undoCommitted(ids) { board.undone.push([...ids]); return board.result },
    focusDrafts() { board.focused += 1 },
  }
  const plan = useBoardPlan(7)
  plan.attach(board)
  return { server, board, plan, peek: usePeek(7) }
}

test('빈 말로 첫 초안을 받아 점선으로만 띄우고 화면을 옮긴다', async () => {
  const { server, board, plan } = setup()
  await plan.send('')
  assert.deepEqual([server.calls[0].path, server.calls[0].method], ['/api/meetings/7/board-plan', 'POST'])
  assert.deepEqual(server.calls[0].body, { instruction: '', currentDrafts: [], currentArrows: [], hasRecentCommit: false })
  assert.deepEqual([plan.drafts.length, plan.arrows.length, board.focused, board.commits.length], [2, 1, 1, 0])
  assert.deepEqual([plan.thread[0].status, plan.thread[0].reply], ['done', '답'])
})

test('직접 조작은 서버 없이 바로 바뀌고, 그 결과를 다음 말과 함께 보낸다', async () => {
  const { server, plan } = setup()
  await plan.send('')
  plan.moveDraft('d1', 500, 600)
  plan.editDraftText('d1', '새 제목\n· 하나\n· 둘\n· 셋\n· 넷\n· 다섯')
  plan.editDraftText('d1', '   ')
  assert.deepEqual([...at(plan.drafts[0]), plan.drafts[0].title], [500, 600, '새 제목'])
  plan.dropDraft('d2')
  assert.deepEqual([plan.drafts.length, plan.arrows.length, server.calls.length], [1, 0, 1])
  server.respond = () => json(answer('UPDATE_DRAFT', { drafts: [memo('d1', '새 제목', { fill: 'pink', keepPosition: true })] }))
  await plan.send(' 분홍색으로 ')
  const { instruction, currentDrafts, currentArrows } = server.calls[1].body
  assert.deepEqual([instruction, currentDrafts.length, currentDrafts[0].title, currentArrows], ['분홍색으로', 1, '새 제목', []])
  assert.deepEqual(Object.keys(currentDrafts[0]).sort(), ['cells', 'draftId', 'fill', 'keepPosition', 'text', 'title', 'type'])
  assert.deepEqual([...at(plan.drafts[0]), plan.drafts[0].fill], [500, 600, 'pink'])
})

test('마지막 초안까지 빼거나 취소하면 초안을 끝낸다', async () => {
  const { plan } = setup()
  await plan.send('')
  plan.dropDraft('d1')
  plan.dropDraft('d2')
  assert.deepEqual([plan.drafts, plan.arrows], [[], []])
  await plan.send('')
  plan.cancel()
  assert.deepEqual([plan.drafts, plan.arrows, plan.hasRecentCommit], [[], [], false])
})

test('버튼으로 넣고 되돌린다', async () => {
  const { board, plan } = setup()
  await plan.send('')
  plan.moveDraft('d1', 10, 20)
  assert.equal(plan.commit(), true)
  assert.deepEqual([at(board.commits[0].drafts[0]), board.commits[0].arrows.length], [[10, 20], 1])
  assert.deepEqual([plan.drafts.length, plan.lastCommittedIds, plan.hasRecentCommit], [0, ['e1', 'e2', 'a1'], true])
  board.result = null
  assert.deepEqual([plan.undoLastCommit(), plan.hasRecentCommit], [false, true])
  board.result = { removed: 2, kept: 1 }
  assert.deepEqual([plan.undoLastCommit(), plan.hasRecentCommit], [true, false])
  assert.match(plan.feedback, /다른 참여자가 고친 요소 1개/)
})

test('보드에 연결되지 않았으면 초안을 지키고, 말로 승인했어도 넣었다고 하지 않는다', async () => {
  const { server, board, plan } = setup()
  await plan.send('')
  board.online = false
  assert.deepEqual([plan.commit(), plan.drafts.length, plan.hasRecentCommit], [false, 2, false])
  server.respond = () => json(answer('APPROVE', { reply: '넣었어요.', drafts: [memo('d1', undefined, { keepPosition: true })] }))
  await plan.send('넣어줘')
  assert.equal(plan.drafts.length, 1)
  assert.match(plan.thread.at(-1).reply, /연결된 뒤 다시/)
})

test('고쳐서 바로 넣으라는 말은 최종안으로 넣는다', async () => {
  const { server, board, plan } = setup()
  await plan.send('')
  plan.moveDraft('d1', 50, 60)
  server.respond = () => json(answer('APPROVE', { drafts: [memo('d1', undefined, { keepPosition: true })], arrows: [{ fromDraftId: 'd1', toDraftId: 'd2' }] }))
  await plan.send('2번 빼고 바로 넣어줘')
  assert.deepEqual(board.commits.map(c => [c.drafts.map(d => [d.draftId, d.x, d.y]), c.arrows]), [[[['d1', 50, 60]], []]])
  assert.deepEqual([plan.drafts.length, plan.hasRecentCommit], [0, true])
})

test('말로 취소하고 되돌리고, 되묻는 답이면 초안을 그대로 둔다', async () => {
  const { server, board, plan } = setup()
  await plan.send('')
  const before = JSON.stringify(plan.drafts)
  server.respond = () => json(answer('CLARIFY', { reply: '무엇을 바꿀까요?' }))
  await plan.send('음')
  assert.deepEqual([JSON.stringify(plan.drafts), plan.thread.at(-1).reply], [before, '무엇을 바꿀까요?'])
  plan.commit()
  server.respond = () => json(answer('UNDO_LAST_COMMIT'))
  await plan.send('방금 넣은 거 되돌려줘')
  assert.equal(server.calls.at(-1).body.hasRecentCommit, true)
  assert.deepEqual([board.undone, plan.hasRecentCommit], [[['e1', 'e2', 'a1']], false])
  server.respond = () => json(answer('UPDATE_DRAFT', { drafts: [memo('d1')] }))
  await plan.send('')
  server.respond = () => json(answer('CANCEL'))
  await plan.send('취소해줘')
  assert.deepEqual([plan.drafts.length, board.commits.length], [0, 1])
})

test('답을 기다리는 동안 직접 고친 것이 우선하고, 취소하면 늦은 답을 버린다', async () => {
  const { server, plan } = setup()
  await plan.send('')
  let reply
  server.respond = () => new Promise(r => { reply = r })
  let running = plan.send('파란색으로')
  plan.moveDraft('d1', 9, 8)
  plan.editDraftText('d1', '내가 고친 말')
  plan.dropDraft('d2')
  await plan.send('기다리는 동안 온 말')
  assert.equal(server.calls.length, 2)
  reply(json(answer('UPDATE_DRAFT', { drafts: [memo('d1', undefined, { fill: 'blue', keepPosition: true }), table('d2')] })))
  await running
  assert.deepEqual(plan.drafts.map(d => [d.draftId, d.x, d.y, d.text, d.fill]), [['d1', 9, 8, '내가 고친 말', 'blue']])

  running = plan.send('초록색으로')
  plan.cancel()
  assert.equal(server.calls.at(-1).signal.aborted, true)
  reply(json(answer('UPDATE_DRAFT', { drafts: [memo('d1')] })))
  await running
  assert.deepEqual([plan.drafts.length, plan.loading, plan.thread.at(-1).status], [0, false, 'stopped'])
})

test('실패하면 초안을 두고 같은 말을 다시 보내며, 회의를 나가면 모두 비운다', async () => {
  const { server, peek, plan } = setup()
  await plan.send('')
  plan.commit()
  await plan.send('')
  server.respond = () => json({ code: 'AI_TIMEOUT', message: '' }, 504)
  await plan.send('표로 바꿔줘')
  assert.deepEqual([plan.thread.at(-1).status, plan.drafts.length], ['error', 2])
  assert.match(plan.error, /오래 걸려/)
  server.respond = () => json(answer('UPDATE_DRAFT', { drafts: [table('d1')] }))
  await plan.retry()
  assert.deepEqual([server.calls.at(-1).body.instruction, plan.thread.length, plan.error, plan.drafts[0].type], ['표로 바꿔줘', 3, '', 'table'])
  let reply
  server.respond = () => new Promise(r => { reply = r })
  const running = plan.send('더 크게')
  peek.leave()
  reply(json({ code: 'UNAUTHORIZED', message: '' }, 401))
  await running
  assert.deepEqual([plan.drafts, plan.thread, plan.lastCommittedIds, plan.loading, peek.expired], [[], [], [], false, false])
})

// --- 입력창 ---

const routed = (texts, state, expected) => { for (const text of texts) assert.equal(toBoardPlan(text, state), expected, text) }

test('초안이 없으면 보드에 그리라는 말과 되돌리기만 보드 정리로 보낸다', () => {
  routed(['보드에 정리해줘', '결론 보드에 올려줘', '할 일 표로 보드에 그려줘', '표로 보드에 그려줘', '보드에 정리해 줄래?', '뭐가 정해졌는지 보드에 정리해줘'], {}, true)
  routed(['보드에 뭐 있어?', '보드에 누가 정리했어', '보드에 있는 카카오 메모 찾아줘', '결정 정리해줘', '회의록 만들어줘', '카카오 로그인은 왜 빠졌어?',
    '방금 넣은 거 되돌려줘', '좋아'], {}, false)
  routed(['방금 넣은 거 되돌려줘', '방금 보드에 올린 거 취소해줘', '되돌려줘'], { hasRecentCommit: true }, true)
  routed(['방금 넣은 거 왜 되돌렸어?', '버린 아이디어 찾아줘'], { hasRecentCommit: true }, false)
  routed(['결정만 정리해줘'], { view: 'board-plan' }, true)
  routed(['회의록 만들어줘', '카카오는 왜 빠졌어?'], { view: 'board-plan' }, false)
})

test('초안이 떠 있으면 고치고 승인하는 말을 보내고, 질문은 묻기로 남긴다', () => {
  const state = { hasDrafts: true, view: 'ask' }
  routed(['초록색으로 바꿔줘', '세로로', '할 일은 표로 바꿔줘', '화살표로 이어줘', '오른쪽으로 좀 더 옮겨줘', '2번 빼고 바로 넣어줘', '좋아 넣어줘', '응', '됐어',
    '취소', '취소해줘', '보드에 넣어줘', '초록색으로 바꿔 줄 수 있어?', '더 짧게 다듬어줘'], state, true)
  const questions = ['카카오 로그인은 왜 빠졌어?', '누가 하기로 했지?', '로그인 결정 이유 알려줘', '이 카드는 어디서 나온 말이야?', '카카오 얘기 있었어']
  routed([...questions, '회의록 만들어줘', '버린 아이디어 찾아줘', '캐치업 해줘'], state, false)
  routed(['담당자도 같이 적어줘', '더 간단하게', '결정만 정리해줘'], { ...state, view: 'board-plan' }, true)
  routed(questions, { ...state, view: 'board-plan' }, false)
})
