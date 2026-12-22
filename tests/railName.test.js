import test from 'node:test'
import assert from 'node:assert/strict'
import { nameSlide } from '../src/app/railName.js'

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
