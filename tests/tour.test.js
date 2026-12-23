import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { authGuard } from '../src/auth/routes.js'
import { episodeLocation, leave, openShelf, tourRoutes } from '../src/tour/entry.js'
import { CHAT, CLOCK, LAST, MEMOS, isShown } from '../src/tour/story.js'

const dir = new URL('../src/tour/', import.meta.url)
const fakeRouter = () => { const went = []; return { went, back: () => went.push('back'), replace: to => went.push(to) } }
const cameFrom = back => { globalThis.history = { state: { back } } }

test('체험은 로그인 확인 없이 열린다', async () => {
  const auth = { restore() { throw new Error('체험은 로그인 확인 요청을 보내면 안 된다') } }
  assert.equal(await authGuard({ fullPath: '/tour/memo', meta: tourRoutes[0].meta }, auth), true)
})

test('나가면 들어온 화면으로, 링크로 바로 왔으면 홈으로 간다', () => {
  const router = fakeRouter()
  cameFrom('/chatroom/3'); leave(router)
  cameFrom(null); leave(router)
  assert.deepEqual(router.went, ['back', '/'])
})

test('다른 체험 보기는 모아보기에서 왔을 때만 뒤로 간다', () => {
  const router = fakeRouter()
  cameFrom('/tour'); openShelf(router)
  cameFrom('/'); openShelf(router)
  assert.deepEqual(router.went, ['back', { name: 'tour' }])
})

test('주소에 있는 체험은 모두 각본이 있다', () => {
  const script = readFileSync(new URL('play.js', dir), 'utf8')
  const ids = tourRoutes[0].path.match(/\((.+)\)/)[1].split('|')
  assert.equal(ids.length, 6)
  for (const id of ids) assert.match(script, new RegExp(`^ {4}${id}: \\{ steps: \\d`, 'm'))
  assert.deepEqual(episodeLocation('memo'), { name: 'tour', params: { episode: 'memo' } })
})

test('지운 메모는 지운 뒤에는 안 보이고, 되살리면 지금에만 다시 보인다', () => {
  const lost = MEMOS.find(memo => memo.id === 'n')
  assert.deepEqual([0, 2, LAST].map(t => isShown(lost, t)), [false, true, false])
  assert.equal(isShown(lost, LAST, true), true)
  assert.equal(isShown(lost, 5, true), false)
  assert.equal(CHAT.length, LAST + 1)
  assert.equal(CLOCK.length, LAST + 1)
})

// 체험이 실제 서비스에 영향을 주지 않는다는 약속을 지킨다.
test('체험은 서버와 저장소를 쓰지 않고 실제 화면을 불러오지 않는다', () => {
  for (const file of readdirSync(dir).filter(name => /\.(js|vue)$/.test(name))) {
    const code = readFileSync(new URL(file, dir), 'utf8')
    assert.doesNotMatch(code, /fetch\(|WebSocket|localStorage|sessionStorage/, file)
    const outside = [...code.matchAll(/from '(\.\.\/[^']+)'/g)].map(match => match[1])
    // 카드만 워크스페이스가 있는지 읽는다.
    assert.deepEqual(outside, file === 'TourCard.vue' ? ['../chat/rooms.js'] : [], file)
  }
})

test('체험 스타일은 .tour-page 밖으로 새지 않는다', () => {
  const css = readFileSync(new URL('tour.css', dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const top = []
  let depth = 0, start = 0
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) top.push(css.slice(start, i).trim())
    if (css[i] === '}' && --depth === 0) start = i + 1
  }
  assert.equal(depth, 0)
  assert.ok(top.every(name => name === '.tour-page' || name.startsWith('@keyframes tour-')), top.join())
})
