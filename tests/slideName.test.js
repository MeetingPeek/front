import test from 'node:test'
import assert from 'node:assert/strict'
import { nameSlide, shortName } from '../src/app/slideName.js'

test('칸에 다 들어가는 이름은 움직이지 않는다', () => {
  assert.equal(nameSlide(100, 140), null)
  assert.equal(nameSlide(140, 140), null)
})

test('넘친 만큼만 움직이고, 길수록 오래 걸린다', () => {
  assert.equal(nameSlide(300, 140).distance, 160)
  assert.ok(nameSlide(600, 140).seconds > nameSlide(300, 140).seconds)
})

test('조금만 넘쳐도 너무 빨리 왕복하지 않는다', () => {
  assert.deepEqual(nameSlide(142, 140), { distance: 2, seconds: 1.2 })
})

test('문장에 넣는 이름은 길 때만 줄이고, 이모지를 반으로 자르지 않는다', () => {
  assert.equal(shortName('황성민'), '황성민')
  assert.equal(shortName('가'.repeat(16)), '가'.repeat(16))
  assert.equal(shortName('가'.repeat(100)), '가'.repeat(16) + '…')
  assert.equal(shortName('😀'.repeat(20), 2), '😀😀…')
})
