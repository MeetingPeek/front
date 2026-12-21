import test from 'node:test'
import assert from 'node:assert/strict'
import { createParticipants, createPresence } from '../src/canvas/presence.js'

test('회의를 나가면(LEAVE) 그 사람의 커서와 그리던 선이 바로 사라진다', () => {
  const presence = createPresence({ me: 5, now: () => 0 })
  presence.handle({ who: 8, type: 'CURSOR', points: [[10, 10]] })
  presence.handle({ who: 8, type: 'STROKE_PREVIEW', strokeId: 'p1', chunk: 0, points: [[1, 1]] })
  presence.handle({ who: 9, type: 'CURSOR', points: [[20, 20]] })
  assert.equal(presence.handle({ who: 8, type: 'JOIN' }), false) // 입장은 그릴 것이 없다
  assert.equal(presence.handle({ who: 8, type: 'LEAVE' }), true)
  assert.deepEqual(presence.cursors().map(c => c.who), [9])
  assert.equal(presence.strokes().length, 0)
  assert.equal(presence.handle({ who: 8, type: 'LEAVE' }), false) // 이미 지웠으면 바뀐 것 없음
})

test('접속자 목록은 나를 늘 포함하고, JOIN/LEAVE로 맞춘다', () => {
  const people = createParticipants({ me: 5 })
  assert.deepEqual(people.list(), [5])
  people.load([12, 23])
  assert.deepEqual(people.list(), [5, 12, 23])
  assert.equal(people.handle({ who: 30, type: 'JOIN' }), true)
  people.handle({ who: 12, type: 'LEAVE' })
  people.handle({ who: 5, type: 'LEAVE' }) // 내 LEAVE(다른 탭)로 나를 빼지 않는다
  assert.deepEqual(people.list(), [5, 23, 30])
  assert.equal(people.handle({ who: 8, type: 'CURSOR', points: [[1, 1]] }), false)
})

test('목록을 조회하는 동안 받은 JOIN/LEAVE는 받은 목록 위에 차례로 적용한다', () => {
  const people = createParticipants({ me: 5 })
  people.begin()
  people.handle({ who: 40, type: 'JOIN' })
  people.handle({ who: 12, type: 'LEAVE' })
  assert.deepEqual(people.list(), [5]) // 조회가 끝나기 전에는 그대로
  people.load([12, 23]) // 응답에는 아직 12가 있고 40이 없다
  assert.deepEqual(people.list(), [5, 23, 40])
  // 다시 연결하면 처음부터 다시 맞춘다
  people.begin()
  people.load([23])
  assert.deepEqual(people.list(), [5, 23])
})
