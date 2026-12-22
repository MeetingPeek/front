import test from 'node:test'
import assert from 'node:assert/strict'
import { timeReader } from '../src/replay/time.js'

const at = (...parts) => new Date(...parts).toISOString()
const reader = (...times) => timeReader(times.map(t => ({ at: t })))

test('기록이 하루 안이면 시간만 보여 준다', () => {
  const read = reader(at(2026, 11, 21, 9, 0), at(2026, 11, 21, 14, 30))
  assert.deepEqual(read(at(2026, 11, 21, 14, 30)), { date: '', time: '14:30', text: '14:30' })
})

test('기록이 여러 날이면 첫날에도 날짜를 붙인다', () => {
  const read = reader(at(2026, 11, 21, 14, 30), at(2026, 11, 22, 9, 5))
  assert.equal(read(at(2026, 11, 21, 14, 30)).text, '12월 21일 (월) 14:30')
  assert.equal(read(at(2026, 11, 22, 9, 5)).text, '12월 22일 (화) 09:05')
})

test('자정을 넘기면 몇 분 차이여도 날짜가 붙고, 자정은 00시로 쓴다', () => {
  const read = reader(at(2026, 11, 21, 23, 59), at(2026, 11, 22, 0, 0))
  assert.equal(read(at(2026, 11, 22, 0, 0)).text, '12월 22일 (화) 00:00')
})

test('해가 바뀌면 연도까지 붙인다', () => {
  const read = reader(at(2026, 11, 31, 23, 50), at(2027, 0, 1, 0, 10))
  assert.equal(read(at(2026, 11, 31, 23, 50)).text, '2026년 12월 31일 (목) 23:50')
  assert.equal(read(at(2027, 0, 1, 0, 10)).text, '2027년 1월 1일 (금) 00:10')
})

test('기록이 없어도 만들 수 있다', () => {
  assert.doesNotThrow(() => timeReader([]))
})
