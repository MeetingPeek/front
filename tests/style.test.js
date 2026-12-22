import test from 'node:test'
import assert from 'node:assert/strict'
import { commonValue, styleChanges, supports } from '../src/canvas/style.js'

const memo = { id: 'm', type: 'memo', fill: 'yellow', textColor: 'ink' }
const rect = { id: 'r', type: 'rect', fill: 'white' }
const ellipse = { id: 'e', type: 'ellipse', fill: 'white' }
const text = { id: 't', type: 'text', textColor: 'ink' }
const arrow = { id: 'a', type: 'arrow', points: [[0, 0], [1, 1]] }

test('배경은 메모·사각형·원, 글자색은 메모·텍스트만 가진다. 선은 색이 없다', () => {
  assert.deepEqual([memo, rect, ellipse, text, arrow].map(el => supports(el, 'fill')), [true, true, true, false, false])
  assert.deepEqual([memo, rect, ellipse, text, arrow].map(el => supports(el, 'textColor')), [true, false, false, true, false])
})

test('고른 요소의 색이 같으면 그 값, 섞이면 null, 그 속성이 없으면 undefined', () => {
  assert.equal(commonValue([rect, ellipse, arrow], 'fill'), 'white')
  assert.equal(commonValue([rect, memo], 'fill'), null)
  assert.equal(commonValue([rect, arrow], 'textColor'), undefined)
})

test('바꿀 요소만 수정 목록에 넣고, 바꾸기 전 값을 함께 준다', () => {
  assert.deepEqual(styleChanges([memo, rect, ellipse, text, arrow], 'fill', 'white'), [
    { id: 'm', changes: { fill: 'white' }, before: { fill: 'yellow' } },
  ])
  assert.deepEqual(styleChanges([memo, text], 'textColor', 'pink').map(c => c.id), ['m', 't'])
})

test('정해진 색이 아니면 아무것도 바꾸지 않는다(서버가 거절하는 값)', () => {
  assert.deepEqual(styleChanges([rect], 'fill', '#ff0000'), [])
  assert.deepEqual(styleChanges([memo], 'textColor', 'none'), [])
  assert.deepEqual(styleChanges([memo], 'stroke', 'ink'), [])
})

test('글씨 크기: 기본 크기는 보통으로 읽고, 이미 그 단계면 바꾸지 않는다', () => {
  const sized = [{ ...memo, fontSize: 19 }, { ...text, fontSize: 20 }, rect]
  assert.equal(commonValue(sized, 'fontSize'), 20)
  assert.deepEqual(styleChanges(sized, 'fontSize', 20), [])
  assert.deepEqual(styleChanges(sized, 'fontSize', 32), [
    { id: 'm', changes: { fontSize: 32 }, before: { fontSize: 19 } },
    { id: 't', changes: { fontSize: 32 }, before: { fontSize: 20 } },
  ])
  assert.deepEqual(styleChanges(sized, 'fontSize', 33), [])
})
