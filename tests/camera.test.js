import test from 'node:test'
import assert from 'node:assert/strict'
import { ZOOM, centerOn, contentBox, panBy, toWorld, wheelFactor, zoomAt } from '../src/canvas/camera.js'

test('화면 점을 보드 좌표로 바꾼다. 음수 좌표도 그대로 쓴다', () => {
  const cam = { x: 300, y: 200, z: 2 }
  assert.deepEqual(toWorld(cam, 300, 200), { x: 0, y: 0 })
  assert.deepEqual(toWorld(cam, 500, 100), { x: 100, y: -50 })
  assert.deepEqual(toWorld({ x: 0, y: 0, z: 1 }, -40, -10), { x: -40, y: -10 })
})

test('끌어서 옮기는 데에는 끝이 없다', () => {
  let cam = { x: 0, y: 0, z: 1 }
  for (let i = 0; i < 100; i++) cam = panBy(cam, 500, -500)
  assert.deepEqual(cam, { x: 50000, y: -50000, z: 1 })
})

test('확대·축소해도 마우스 아래 보드 위치는 그대로다', () => {
  const cam = { x: 120, y: -40, z: 1 }
  const before = toWorld(cam, 400, 300)
  const zoomed = zoomAt(cam, 400, 300, 1.5)
  assert.equal(zoomed.z, 1.5)
  const after = toWorld(zoomed, 400, 300)
  assert.ok(Math.abs(after.x - before.x) < 1e-9 && Math.abs(after.y - before.y) < 1e-9)
})

test('배율은 정해진 범위를 넘지 않는다', () => {
  assert.equal(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 100).z, ZOOM.max)
  assert.equal(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 0.001).z, ZOOM.min)
  // 끝에 닿은 채 더 굴려도 화면이 밀리지 않는다.
  const top = { x: 10, y: 20, z: ZOOM.max }
  assert.deepEqual(zoomAt(top, 300, 300, 2), top)
})

test('휠을 위로 굴리면 커지고 아래로 굴리면 작아진다', () => {
  assert.ok(wheelFactor(-100) > 1)
  assert.ok(wheelFactor(100) < 1)
  assert.equal(wheelFactor(0), 1)
  // 한 번에 튀는 값은 잘라서 너무 크게 바뀌지 않는다.
  assert.equal(wheelFactor(-1000), wheelFactor(-100))
})

test('처음 화면은 요소들이 모인 곳의 가운데를 보여 준다', () => {
  const list = [
    { x: -200, y: 100, width: 100, height: 50 },
    { x: 300, y: 400, width: 0, height: 0, points: [] },
  ]
  const box = contentBox(list)
  assert.deepEqual(box, { x: -200, y: 100, width: 500, height: 300 })
  const cam = centerOn(box, 800, 600)
  assert.deepEqual(toWorld(cam, 400, 300), { x: 50, y: 250 })
})

test('요소가 없으면 보드 원점을 화면 가운데에 둔다', () => {
  assert.equal(contentBox([]), null)
  assert.deepEqual(centerOn(null, 800, 600), { x: 400, y: 300, z: 1 })
})
