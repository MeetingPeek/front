import test from 'node:test'
import assert from 'node:assert/strict'
import { ZOOM, centerAt, centerOn, contentBox, edgeMarker, fitView, panBy, pinch, toScreen, toWorld, wheelFactor, zoomAt, zoomTo } from '../src/canvas/camera.js'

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

test('화면 안에 보이는 참여자는 테두리 표시를 하지 않는다 (F-025)', () => {
  assert.equal(edgeMarker({ x: 400, y: 300 }, 800, 600), null)
  // 여백(도구 막대, 타임라인) 아래에 가려지는 곳은 화면 밖으로 본다.
  assert.ok(edgeMarker({ x: 400, y: 40 }, 800, 600, { top: 80 }))
})

test('화면 밖 참여자는 그 방향의 테두리 위에 표시한다', () => {
  const inset = { top: 80, right: 16, bottom: 16, left: 16 }
  // 오른쪽 멀리: 오른쪽 테두리, 방향 0
  const right = edgeMarker({ x: 5000, y: (80 + 584) / 2 }, 800, 600, inset)
  assert.equal(right.x, 784)
  assert.equal(right.angle, 0)
  // 왼쪽 위 대각선: 테두리 안쪽 사각형 위에 있고 방향은 왼쪽 위
  const corner = edgeMarker({ x: -1000, y: -1000 }, 800, 600, inset)
  assert.ok(corner.x >= 16 && corner.y >= 80 && (corner.x === 16 || corner.y === 80))
  assert.ok(corner.angle < -Math.PI / 2 && corner.angle > -Math.PI)
  // 바로 아래
  const below = edgeMarker({ x: 400, y: 9000 }, 800, 600, inset)
  assert.deepEqual([below.x, below.y], [400, 584])
})

test('누르면 그 참여자 위치가 화면 가운데에 오고 배율은 그대로다', () => {
  const cam = { x: 10, y: 20, z: 2 }
  const moved = centerAt(cam, 1500, -300, 800, 600)
  assert.equal(moved.z, 2)
  assert.deepEqual(toScreen(moved, 1500, -300), { x: 400, y: 300 })
})

test('화면 맞춤: 넓게 퍼진 요소는 줄여서 여백 안쪽 가운데에 모두 들어온다', () => {
  const box = { x: -1000, y: 200, width: 3000, height: 1000 }
  const inset = { top: 100, right: 20, bottom: 100, left: 20 }
  const cam = fitView(box, 800, 600, inset)
  // 가로가 더 빡빡하다: (800 - 40) / 3000
  assert.equal(cam.z, 760 / 3000)
  const topLeft = toScreen(cam, box.x, box.y)
  const bottomRight = toScreen(cam, box.x + box.width, box.y + box.height)
  assert.ok(topLeft.x >= 20 - 0.5 && bottomRight.x <= 780 + 0.5)
  assert.ok(topLeft.y >= 100 - 0.5 && bottomRight.y <= 500 + 0.5)
  // 가운데는 안쪽 영역의 가운데
  const center = toScreen(cam, box.x + box.width / 2, box.y + box.height / 2)
  assert.ok(Math.abs(center.x - 400) <= 0.5 && Math.abs(center.y - 300) <= 0.5)
})

test('화면 맞춤: 작은 요소 하나는 100%보다 키우지 않고 가운데에만 둔다', () => {
  const cam = fitView({ x: 50, y: 50, width: 100, height: 80 }, 800, 600)
  assert.equal(cam.z, 1)
  assert.deepEqual(toScreen(cam, 100, 90), { x: 400, y: 300 })
})

test('화면 맞춤: 아주 넓으면 최소 배율에서 멈추고, 요소가 없으면 원점을 100%로 가운데에 둔다', () => {
  assert.equal(fitView({ x: 0, y: 0, width: 1e6, height: 10 }, 800, 600).z, ZOOM.min)
  assert.deepEqual(fitView(null, 800, 600), { x: 400, y: 300, z: 1 })
  // 높이나 폭이 0인 상자(가로선 하나)도 나누기 오류 없이 맞춘다
  const line = fitView({ x: 0, y: 0, width: 400, height: 0 }, 800, 600)
  assert.equal(line.z, 1)
})

test('확대·축소 버튼은 화면 가운데를 기준으로 하고 한계를 넘지 않는다', () => {
  const cam = { x: 100, y: 50, z: 1 }
  const zoomed = zoomTo(cam, 2, 800, 600)
  assert.equal(zoomed.z, 2)
  // 화면 가운데 아래의 보드 위치는 그대로
  assert.deepEqual(toWorld(zoomed, 400, 300), toWorld(cam, 400, 300))
  assert.equal(zoomTo(cam, 99, 800, 600).z, ZOOM.max)
  assert.equal(zoomTo(cam, 0, 800, 600).z, ZOOM.min)
})

test('두 손가락으로 벌리면 손가락 아래 보드 위치가 손가락을 따라온다', () => {
  const cam = { x: 30, y: -20, z: 0.8 }
  const from = [{ x: 100, y: 200 }, { x: 200, y: 200 }]
  const to = [{ x: 60, y: 260 }, { x: 260, y: 260 }]
  const next = pinch(cam, from, to)
  assert.ok(Math.abs(next.z - 1.6) < 1e-9)
  from.forEach((p, i) => {
    const before = toWorld(cam, p.x, p.y)
    const after = toWorld(next, to[i].x, to[i].y)
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1e-9)
  })
})

test('두 손가락을 나란히 끌면 배율은 그대로 두고 옮기기만 한다', () => {
  const cam = { x: 0, y: 0, z: 1 }
  const next = pinch(cam, [{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 130, y: 60 }, { x: 230, y: 60 }])
  assert.deepEqual(next, { x: 30, y: -40, z: 1 })
})

test('두 손가락 확대도 배율 범위를 넘지 않고, 손가락이 겹쳐도 값이 깨지지 않는다', () => {
  const cam = { x: 0, y: 0, z: 1 }
  const near = [{ x: 100, y: 100 }, { x: 100, y: 100 }]
  const far = [{ x: 0, y: 100 }, { x: 900, y: 100 }]
  assert.equal(pinch(cam, near, far).z, ZOOM.max)
  assert.equal(pinch(cam, far, near).z, ZOOM.min)
})

test('작은 보드는 손으로 줄일 수 있는 한계보다 더 줄여서 큰 보드도 다 담는다', () => {
  const box = { x: -2000, y: -1000, width: 6000, height: 3000 }
  assert.equal(fitView(box, 390, 176).z, ZOOM.min)
  const cam = fitView(box, 390, 176, {}, 1, 0.04)
  assert.ok(cam.z < ZOOM.min && box.width * cam.z <= 390 && box.height * cam.z <= 176)
})
