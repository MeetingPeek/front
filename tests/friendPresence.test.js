import test from 'node:test'
import assert from 'node:assert/strict'
import { lastSeenText, presenceState, presenceText } from '../src/friend/presence.js'

// 어느 시간대에서 돌려도 같도록 로컬 시각으로 만듭니다.
const at = (...parts) => new Date(...parts).toISOString()
const NOW = new Date(2026, 11, 23, 15, 0).getTime()

test('마지막 접속 문구: 1시간 안은 몇 분 전, 그 전은 오늘·어제·날짜', () => {
  const cases = [
    [at(2026, 11, 23, 14, 59, 30), '방금 전'],
    [at(2026, 11, 23, 15, 0, 20), '방금 전'], // 서버 시계가 조금 빠를 때
    [at(2026, 11, 23, 14, 55), '5분 전'],
    [at(2026, 11, 23, 14, 0, 1), '59분 전'],
    [at(2026, 11, 23, 14, 0), '오늘 14:00'],
    [at(2026, 11, 23, 0, 5), '오늘 00:05'],
    [at(2026, 11, 22, 23, 59), '어제 23:59'],
    [at(2026, 11, 21, 9, 3), '12월 21일 09:03'],
    [at(2025, 11, 23, 9, 3), '2025년 12월 23일'],
  ]
  for (const [value, text] of cases) assert.equal(lastSeenText(value, NOW), text)
})

test('자정을 막 넘긴 때와 새해 첫날에도 어제를 맞게 센다', () => {
  assert.equal(lastSeenText(at(2026, 11, 23, 23, 50), new Date(2026, 11, 24, 0, 10).getTime()), '20분 전')
  assert.equal(lastSeenText(at(2026, 11, 31, 22, 0), new Date(2027, 0, 1, 9, 0).getTime()), '어제 22:00')
})

test('말풍선: 접속 중, 오프라인, 기록 없음, 확인 중을 구분한다', () => {
  assert.equal(presenceText({ online: true, lastSeenAt: null }, false, NOW), '지금 접속 중')
  assert.equal(presenceText({ online: false, lastSeenAt: at(2026, 11, 23, 14, 55) }, false, NOW), '마지막 접속: 5분 전')
  assert.equal(presenceText({ online: false, lastSeenAt: null }, false, NOW), '마지막 접속 기록이 없어요')
  assert.equal(presenceText({ online: false, lastSeenAt: '이상한 값' }, false, NOW), '마지막 접속 기록이 없어요')
  assert.equal(presenceText({ online: true, lastSeenAt: null }, true, NOW), '접속 상태를 확인하고 있어요')
  // 접속 상태를 아직 보내지 않는 서버
  assert.equal(presenceState({ userId: 1 }), 'unknown')
})
