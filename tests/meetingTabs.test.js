import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick, reactive, ref } from 'vue'
import { useMeetingTabs } from '../src/meeting/meetingTabs.js'

const chat = (seq, who, payload = {}) => ({ seq, type: 'CHAT', who, payload })
const edit = (seq, who) => ({ seq, type: 'ELEMENT_CREATE', who, payload: {} })

function setup({ narrow = true, events = [chat(1, 8), edit(2, 8)] } = {}) {
  const replay = reactive({ loaded: true, events: [...events], get total() { return this.events.length } })
  const peek = reactive({
    open: false, view: 'home', tour: null,
    show(id) { this.view = id; this.open = true },
    close() { this.open = false },
  })
  const size = { narrow: ref(narrow) }
  return { replay, peek, ...size, ...useMeetingTabs({ replay, peek, userId: 5, ...size }) }
}

test('넓은 화면에는 탭이 없다', () => {
  const s = setup({ narrow: false })
  assert.equal(s.tab.value, null)
  s.narrow.value = true
  assert.equal(s.tab.value, 'board')
})

test('피크 탭은 패널이 열려 있는지를 따르고, 닫으면 보던 탭으로 돌아간다', () => {
  const s = setup()
  s.pick('chat')
  s.pick('peek')
  assert.equal(s.tab.value, 'peek')
  assert.equal(s.peek.open, true)
  s.peek.close()
  assert.equal(s.tab.value, 'chat')
  s.peek.show('catch-up')
  assert.equal(s.tab.value, 'peek')
  s.pick('board')
  assert.equal(s.tab.value, 'board')
  assert.equal(s.peek.open, false)
})

test('피크를 다시 열면 보던 화면이 이어진다', () => {
  const s = setup()
  s.peek.show('ask')
  s.pick('board')
  s.pick('peek')
  assert.equal(s.peek.view, 'ask')
})

test('채팅에서 피크를 열고 근거를 누르면 보드가 보인다', async () => {
  const s = setup()
  s.pick('chat')
  s.pick('peek')
  s.peek.close()
  s.peek.tour = { entries: [{ text: '근거', seq: 1 }], index: 0 }
  await nextTick()
  assert.equal(s.tab.value, 'board')
})

test('채팅이 안 보이는 동안 온 다른 사람 메시지만 세고, 채팅을 열면 비운다', () => {
  const s = setup()
  assert.equal(s.unread.value, 0)
  s.replay.events.push(chat(3, 8), edit(4, 8), chat(5, 5), chat(6, 5, { agent: { serviceName: 'CLAUDE' } }))
  assert.equal(s.unread.value, 2)
  s.pick('peek')
  assert.equal(s.unread.value, 2)
  s.pick('chat')
  assert.equal(s.unread.value, 0)
  s.replay.events.push(chat(7, 8))
  s.pick('board')
  assert.equal(s.unread.value, 0)
})

test('넓은 화면에서는 채팅이 늘 보이므로 세지 않는다', () => {
  const s = setup({ narrow: false })
  s.replay.events.push(chat(3, 8))
  s.narrow.value = true
  assert.equal(s.unread.value, 0)
})
