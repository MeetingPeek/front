import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAT_MIN_HEIGHT, clampChatHeight, enterFullscreen, exitFullscreen, fullscreen, syncFullscreen } from '../src/canvas/fullscreen.js'

const fakeDoc = () => {
  const doc = { fullscreenElement: null, exits: 0, exitFullscreen: async () => { doc.exits++; doc.fullscreenElement = null } }
  return doc
}

test('브라우저 전체화면이 되면 켜지고, 끝내면 브라우저 전체화면도 끝낸다', async () => {
  const doc = fakeDoc()
  const el = { requestFullscreen: async () => { doc.fullscreenElement = el } }
  await enterFullscreen(el)
  assert.equal(fullscreen.value, true)
  syncFullscreen(doc) // 전체화면 중이면 그대로
  assert.equal(fullscreen.value, true)
  await exitFullscreen(doc)
  assert.equal(fullscreen.value, false)
  assert.equal(doc.exits, 1)
})

test('브라우저가 Esc로 전체화면을 끝내면 상태도 꺼진다', async () => {
  const doc = fakeDoc()
  const el = { requestFullscreen: async () => { doc.fullscreenElement = el } }
  await enterFullscreen(el)
  doc.fullscreenElement = null
  syncFullscreen(doc)
  assert.equal(fullscreen.value, false)
  await exitFullscreen(doc) // 이미 꺼졌으면 아무것도 안 한다
  assert.equal(doc.exits, 0)
})

test('브라우저 전체화면이 막히면 창 안에서 꽉 채우고, 끝낼 때 브라우저를 건드리지 않는다', async () => {
  const doc = fakeDoc()
  await enterFullscreen({ requestFullscreen: async () => { throw new Error('denied') } })
  assert.equal(fullscreen.value, true)
  syncFullscreen(doc) // 브라우저 전체화면이 아니어도 창 안 전체화면은 유지
  assert.equal(fullscreen.value, true)
  await exitFullscreen(doc)
  assert.equal(fullscreen.value, false)
  assert.equal(doc.exits, 0)
  // Fullscreen API가 아예 없는 브라우저도 같다
  await enterFullscreen({})
  assert.equal(fullscreen.value, true)
  await exitFullscreen(doc)
  assert.equal(fullscreen.value, false)
})

test('채팅 패널 높이는 최소 높이와 최대 높이 사이로 자른다', () => {
  assert.equal(clampChatHeight(100, 600), CHAT_MIN_HEIGHT)
  assert.equal(clampChatHeight(420.4, 600), 420)
  assert.equal(clampChatHeight(900, 600), 600)
  // 화면이 너무 낮아도 최소 높이는 지킨다
  assert.equal(clampChatHeight(500, 120), CHAT_MIN_HEIGHT)
})
