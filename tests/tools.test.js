import test from 'node:test'
import assert from 'node:assert/strict'
import { TOOLS, TOOL_BY_KEY, canLock, toolAfterCreate } from '../src/canvas/tools.js'

test('메모, 표, 도형, 화살표는 하나 만들면 선택으로 돌아가고 펜과 지우개는 유지한다', () => {
  const after = locked => Object.fromEntries(TOOLS.map(t => [t.id, toolAfterCreate(t.id, locked)]))
  assert.deepEqual(after(false), {
    select: 'select', memo: 'select', text: 'select', table: 'select', rect: 'select', ellipse: 'select', diamond: 'select', arrow: 'select',
    pen: 'pen', eraser: 'eraser',
  })
  for (const [id, next] of Object.entries(after(true))) assert.equal(next, id)
})

test('이미 이어서 쓰는 도구는 고정하지 않고, 고정 키 Q는 도구 단축키와 겹치지 않는다', () => {
  assert.deepEqual(TOOLS.filter(t => !canLock(t.id)).map(t => t.id), ['select', 'pen', 'eraser'])
  assert.equal(TOOL_BY_KEY.q, undefined)
})
