import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoomPresence, splitMembers } from '../src/chat/roomPresence.js'

const change = (userId, online, meetingId = null, chatroomId = 3) => ({ type: 'PRESENCE_CHANGED', chatroomId, userId, online, meetingId })

test('처음 목록으로 접속 상태와 들어가 있는 회의를 안다', () => {
  const p = createRoomPresence({ me: 12 })
  p.begin()
  p.load([{ userId: 12, online: true, meetingId: null }, { userId: 23, online: true, meetingId: 7 }, { userId: 31, online: false, meetingId: null }])
  assert.deepEqual(p.of(23), { online: true, meetingId: 7 })
  assert.deepEqual(p.of(31), { online: false, meetingId: null })
})

test('바뀐 사람 한 명만 바꾸고, 회의에서 나오면(meetingId null) 회의 표시를 지운다', () => {
  const p = createRoomPresence({ me: 12 })
  p.begin()
  p.load([{ userId: 23, online: true, meetingId: 7 }])
  assert.equal(p.handle(change(23, true, null), 3), true)
  assert.deepEqual(p.of(23), { online: true, meetingId: null })
  p.handle(change(23, false), 3)
  assert.equal(p.of(23).online, false)
})

test('목록을 불러오는 동안 받은 변경은 목록 위에 순서대로 반영한다', () => {
  const p = createRoomPresence({ me: 12 })
  p.begin()
  p.handle(change(31, true), 3)
  p.handle(change(31, true, 9), 3)
  assert.equal(p.of(31).online, false, '목록이 오기 전에는 반영하지 않는다')
  p.load([{ userId: 31, online: false, meetingId: null }])
  assert.deepEqual(p.of(31), { online: true, meetingId: 9 })
})

test('다른 방이나 다른 종류의 메시지는 무시한다', () => {
  const p = createRoomPresence({ me: 12 })
  p.load([])
  assert.equal(p.handle(change(23, true, null, 4), 3), false)
  assert.equal(p.handle({ type: 'MEMBER_JOINED', chatroomId: 3, userId: 23 }, 3), false)
  assert.equal(p.of(23).online, false)
})

test('나는 목록이 늦어도 접속 중이다', () => {
  const p = createRoomPresence({ me: 12 })
  assert.equal(p.of(12).online, true)
  assert.equal(p.of(23).online, false)
})

test('멤버는 방장을 맨 위에 두고 접속 중과 오프라인으로 나눈다', () => {
  const p = createRoomPresence({ me: 12 })
  p.load([{ userId: 23, online: true, meetingId: null }, { userId: 40, online: true, meetingId: null }])
  const members = [
    { userId: 12, nickname: '나', owner: false },
    { userId: 23, nickname: '지호', owner: false },
    { userId: 31, nickname: '서윤', owner: false },
    { userId: 40, nickname: '방장', owner: true },
  ]
  const { online, offline } = splitMembers(members, id => p.of(id))
  assert.deepEqual(online.map(m => m.userId), [40, 12, 23])
  assert.deepEqual(offline.map(m => m.userId), [31])
})
