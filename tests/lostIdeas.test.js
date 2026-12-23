import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { useAuthStore } = await import('../src/auth/store.js')
const { useMeetingReplay } = await import('../src/replay/meetingReplay.js')
const { usePeek } = await import('../src/peek/store.js')
const { extractLostIdeas, matchDeletedCards, useLostIdeas } = await import('../src/peek/lostIdeas.js')

const at = '2026-12-23T05:00:00Z'
const removed = (seq, el, type, data) => ({ seq, type: 'ELEMENT_DELETE', who: 8, el, at, payload: { before: { type, version: 0, data } } })
const box = { x: 0, y: 0, width: 100, height: 80 }
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)) }

test('되살릴 뜻이 있는 삭제만 최근 것부터 꺼낸다', () => {
  const events = [
    { seq: 1, type: 'CHAT', who: 8, el: null, at, payload: { content: '말' } },
    removed(2, 11, 'MEMO', { text: ' 카카오 로그인 ', fill: 'pink' }),
    removed(3, 12, 'MEMO', { text: '  ' }),
    removed(4, 13, 'STROKE', { points: [[0, 0]] }),
    removed(5, 14, 'RECT', box),
    removed(6, 15, 'TABLE', { cells: [['이름', ''], ['지호', ' ']] }),
    removed(7, 16, 'TABLE', { cells: [['', '']] }),
    removed(8, 17, 'ARROW', { startLink: { elementId: 11, x: 0, y: 0 }, endLink: null }),
    removed(9, 18, 'ARROW', { startLink: null, endLink: null }),
    removed(10, 19, 'NEW_TYPE', { text: '모르는 종류' }),
    { ...removed(11, 20, 'MEMO', {}), payload: {} },
    removed(12, 21, 'NOTE', { text: '옛 메모' }),
  ]
  const list = extractLostIdeas(events)
  assert.deepEqual(list.map(({ seq, elementId, type, fill, label }) => [seq, elementId, type, fill, label]), [
    [12, 21, 'memo', 'yellow', '옛 메모'],
    [8, 17, 'arrow', null, '화살표'],
    [6, 15, 'table', null, '이름 · 지호'],
    [2, 11, 'memo', 'pink', '카카오 로그인'],
  ])
  assert.deepEqual([list[0].actorId, list[0].at, list[0].event], [8, at, events[11]])
})

test('AI가 고른 삭제는 이유와 함께 카드로 바꾸고 기록에 없는 순번은 뺀다', () => {
  const events = [{ seq: 1, type: 'CHAT', who: 8, el: null, at, payload: {} }, removed(2, 11, 'MEMO', { text: '카카오' })]
  const cards = matchDeletedCards([
    { seq: 2, elementId: 11, reason: '일정이 빠듯해서요.' }, { seq: 1, elementId: 11, reason: '' }, { seq: 99, elementId: 3, reason: '' },
  ], events)
  assert.deepEqual(cards.map(card => [card.seq, card.label, card.reason]), [[2, '카카오', '일정이 빠듯해서요.']])
})

function setup() {
  setActivePinia(createPinia())
  useAuthStore().setToken('jwt')
  const memo = { ...box, text: '카카오' }
  const events = [
    { seq: 1, type: 'ELEMENT_CREATE', who: 8, el: 11, at, payload: { type: 'MEMO', version: 0, data: memo } },
    removed(2, 11, 'MEMO', memo),
  ]
  globalThis.fetch = async url => new Response(JSON.stringify(
    new URL(url).pathname.endsWith('/events') ? { items: events, nextAfter: 2, hasMore: false } : { seq: 0 },
  ), { headers: { 'content-type': 'application/json' } })
  return { peek: usePeek(7), replay: useMeetingReplay(7), lost: useLostIdeas(7) }
}

test('그때 보기는 지우기 직전 보드에서 그 요소를 고르고, 목록으로 돌아온다', async () => {
  const { peek, replay } = setup()
  peek.show('lost-ideas')
  await peek.startTour([{ text: '지우기 전', seq: 1, selectEl: 11 }]) // 기록을 받기 전에 눌러도 받은 뒤 고른다
  assert.deepEqual([replay.past, replay.selectedIds, peek.open], [1, ['11'], false])
  peek.backToList()
  assert.deepEqual([replay.active, peek.open, peek.view], [false, true, 'lost-ideas'])
})

test('기록을 받는 사이 근거를 떠나면 요소를 고르지 않는다', async () => {
  const { peek, replay } = setup()
  const opening = peek.startTour([{ text: '지우기 전', seq: 1, selectEl: 11 }])
  await peek.startTour([{ text: '다른 근거', seq: 1 }])
  await opening
  await settle()
  assert.deepEqual(replay.selectedIds, [])
})

test('가져온 표시는 회의를 나가면 지운다', () => {
  const { peek, lost } = setup()
  lost.markRestored(2)
  assert.deepEqual([lost.isRestored(2), lost.isRestored(3)], [true, false])
  peek.leave()
  assert.equal(lost.isRestored(2), false)
})
