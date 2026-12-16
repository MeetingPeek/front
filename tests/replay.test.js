import test from 'node:test'
import assert from 'node:assert/strict'
import events from '../src/replay/events.json' with { type: 'json' }
import { replay } from '../src/replay/replay.js'

test('채팅 시점별로 이동 전후의 메모를 재현하고 삭제 이후에는 숨긴다', () => {
  const original = structuredClone(events)
  assert.deepEqual(replay(events, 0), [])
  assert.equal(replay(events, 2)[0].x, 12)
  assert.equal(replay(events, 4)[0].x, 58)
  assert.deepEqual(replay(events, 5), [])
  assert.deepEqual(events, original)
})

test('누락, 중복, 다른 회의 이벤트는 이어서 적용하지 않는다', () => {
  const [first, second, third] = events
  for (const next of [third, first, { ...second, meetingId: 8 }]) {
    assert.throws(() => replay([first, next], 2), /회의 기록/)
  }
})
