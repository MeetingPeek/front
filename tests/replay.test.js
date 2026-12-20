import test from 'node:test'
import assert from 'node:assert/strict'
import { boardAt, checkEvents, position, segments, step, stops, toOp } from '../src/replay/events.js'
import { SAMPLE_EVENTS } from '../src/replay/sample.js'

const events = checkEvents(SAMPLE_EVENTS, { meetingId: 7 })
const chatSeq = id => SAMPLE_EVENTS.find(e => e.payload?.messageId === id).seq
const code = fn => {
  try {
    fn()
  } catch (e) {
    return e.code
  }
  return null
}

test('메모를 옮기기 전과 후의 채팅을 누르면 메모 위치가 다르다', () => {
  const before = boardAt(events, chatSeq(102)).elements['32']
  const after = boardAt(events, chatSeq(103)).elements['32']
  assert.deepEqual([before.x, before.y], [380, 120])
  assert.deepEqual([after.x, after.y], [640, 120])
})

test('지운 메모도 지우기 전 시점에서는 보이고, 지운 뒤에는 없다', () => {
  assert.equal(boardAt(events, chatSeq(104)).elements['34'].text, '초대 링크는 나중에')
  assert.equal(boardAt(events, events.at(-1).seq).elements['34'], undefined)
})

test('0이면 빈 보드, 끝이면 현재 보드. 과거를 봐도 원본 이벤트는 그대로다', () => {
  const copy = structuredClone(SAMPLE_EVENTS)
  assert.equal(boardAt(events, 0).list.length, 0)
  const now = boardAt(events, events.length)
  assert.deepEqual(now.order, ['31', '32', '33'])
  assert.equal(now.elements['31'].text, '친구 목록이 첫 화면 (확정)')
  assert.equal(now.elements['31'].version, 1)
  boardAt(events, 3)
  assert.deepEqual(SAMPLE_EVENTS, copy)
})

test('이벤트를 캔버스 op로 바꾼다. 채팅은 보드를 바꾸지 않는다', () => {
  assert.equal(toOp(SAMPLE_EVENTS[0]), null)
  assert.deepEqual(toOp({ seq: 1, type: 'ELEMENT_CREATE', el: 4, payload: { type: 'NOTE', data: { x: 1 } } }),
    { kind: 'create', element: { x: 1, id: '4', type: 'memo' } })
  assert.deepEqual(toOp({ seq: 2, type: 'ELEMENT_DELETE', el: 4, payload: null }), { kind: 'delete', id: '4' })
  assert.equal(code(() => toOp({ seq: 3, type: 'CURSOR' })), 'UNKNOWN_EVENT')
})

test('빠진 순번을 찾아 알려 준다', () => {
  let err
  try {
    checkEvents(SAMPLE_EVENTS.filter(e => e.seq !== 3 && e.seq !== 5))
  } catch (e) {
    err = e
  }
  assert.equal(err.code, 'MISSING')
  assert.deepEqual(err.missing, [3, 5])
})

test('같은 이벤트가 두 번 오면 하나만 남기고, 순서가 섞여도 순번대로 정리한다', () => {
  const shuffled = [...SAMPLE_EVENTS].reverse().concat(SAMPLE_EVENTS.slice(0, 2))
  assert.deepEqual(checkEvents(shuffled).map(e => e.seq), SAMPLE_EVENTS.map(e => e.seq))
})

test('같은 순번에 다른 이벤트가 있거나 다른 회의 이벤트가 섞이면 오류', () => {
  const other = { ...SAMPLE_EVENTS[1], payload: { type: 'MEMO', data: { x: 9 } } }
  assert.equal(code(() => checkEvents([...SAMPLE_EVENTS, other])), 'DUPLICATE')
  const foreign = SAMPLE_EVENTS.map(e => (e.seq === 4 ? { ...e, meetingId: 8 } : e))
  assert.equal(code(() => checkEvents(foreign, { meetingId: 7 })), 'OTHER_MEETING')
  assert.equal(code(() => checkEvents([{ ...SAMPLE_EVENTS[0], seq: 0 }])), 'BAD_SEQ')
})

test('없는 요소를 고치는 이벤트는 어느 순번에서 깨졌는지 알려 준다', () => {
  const broken = [{ seq: 1, type: 'ELEMENT_UPDATE', el: 99, payload: { data: { x: 1 } }, at: SAMPLE_EVENTS[0].at }]
  let err
  try {
    boardAt(broken, 1)
  } catch (e) {
    err = e
  }
  assert.equal(err.code, 'BROKEN')
  assert.equal(err.seq, 1)
})

test('넘기는 단위: 이벤트, 캔버스 변경(채팅 건너뜀), 3분 공백 구간', () => {
  assert.deepEqual(stops(events, 'event'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  assert.deepEqual(stops(events, 'canvas'), [2, 3, 5, 7, 8, 10, 11])
  assert.deepEqual(segments(events), [[1, 6], [7, 10], [11, 12]])
  assert.deepEqual(stops(events, 'segment'), [6, 10, 12])
})

test('이전/다음과 위치 글자', () => {
  assert.equal(step(events, 'canvas', 3, 1), 5)
  assert.equal(step(events, 'canvas', 3, -1), 2)
  assert.equal(step(events, 'canvas', 2, -1), 0)
  assert.equal(step(events, 'segment', 12, 1), 12)
  assert.equal(position(events, 'event', 4), '4/12')
  assert.equal(position(events, 'canvas', 5), '변경 3/7')
  assert.equal(position(events, 'segment', 8), '구간 2/3')
})
