import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

// 브라우저 sessionStorage 대신 쓰는 메모리 저장소. 스토어를 import하기 전에 준비합니다.
const fakeStorage = map => ({
  getItem: k => (map.has(k) ? map.get(k) : null),
  setItem: (k, v) => map.set(k, String(v)),
  removeItem: k => map.delete(k),
})
const memory = new Map()
const kept = new Map()
globalThis.sessionStorage = fakeStorage(memory)
Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage(kept), configurable: true, writable: true })

const { ApiError, request } = await import('../src/http.js')
const { useAuthStore, safePath } = await import('../src/auth/store.js')
const { authGuard } = await import('../src/auth/routes.js')
const { fieldsFor, useAuthForm } = await import('../src/auth/form.js')

const ME = { userId: 5, loginId: 'jiho', nickname: '지호' }
const TOKEN = { accessToken: 'jwt-1', tokenType: 'Bearer', expiresIn: 900 }

// 경로별 응답을 정해 두고, 받은 요청을 기록하는 가짜 fetch
let calls
function serve(routes) {
  calls = []
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname
    calls.push({ path, method: init.method, auth: init.headers.Authorization, body: init.body && JSON.parse(init.body), credentials: init.credentials })
    const [status, body] = routes[`${init.method} ${path}`] ?? [404, { code: 'NOT_FOUND', message: '없음' }]
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }
}

function freshStore() {
  setActivePinia(createPinia())
  return useAuthStore()
}

beforeEach(() => { memory.clear(); kept.clear() })

test('성공 응답은 데이터를, 204는 null을, 실패는 code와 message를 담은 ApiError를 준다', async () => {
  serve({
    'GET /api/user/me': [200, ME],
    'POST /api/user/logout': [204],
    'POST /api/user/login': [401, { code: 'INVALID_CREDENTIALS', message: '아이디 또는 비밀번호를 확인해 주세요.' }],
  })
  assert.deepEqual(await request('/api/user/me', { token: 't' }), ME)
  assert.equal(calls[0].auth, 'Bearer t')
  assert.equal(calls[0].credentials, 'include')
  assert.equal(await request('/api/user/logout', { method: 'POST' }), null)
  await assert.rejects(request('/api/user/login', { method: 'POST', body: {} }), e =>
    e instanceof ApiError && e.status === 401 && e.code === 'INVALID_CREDENTIALS')
})

test('서버에 닿지 않으면 NETWORK_ERROR', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(request('/api/user/me'), e => e.code === 'NETWORK_ERROR' && e.status === 0)
})

test('오류 코드에 맞는 입력칸을 표시한다', () => {
  assert.deepEqual(fieldsFor('INVALID_CREDENTIALS'), ['loginId', 'password'])
  assert.deepEqual(fieldsFor('LOGIN_ID_ALREADY_EXISTS'), ['loginId'])
  assert.deepEqual(fieldsFor('SIGNUP_SESSION_INVALID'), [])
})

test('로그인하면 토큰을 저장하고 /me로 사용자를 확인한다', async () => {
  serve({ 'POST /api/user/login': [200, TOKEN], 'GET /api/user/me': [200, ME] })
  const auth = freshStore()
  await auth.login({ loginId: 'jiho', password: 'pw' })
  assert.deepEqual(calls.map(c => c.path), ['/api/user/login', '/api/user/me'])
  assert.deepEqual(calls[0].body, { loginId: 'jiho', password: 'pw' })
  assert.equal(calls[1].auth, 'Bearer jwt-1')
  assert.equal(auth.isLoggedIn, true)
  assert.equal(sessionStorage.getItem('meetingpeek.token'), 'jwt-1')
})

test('로그인 유지를 고르면 탭을 닫아도 남고, 로그아웃하면 지운다', async () => {
  serve({ 'POST /api/user/login': [200, TOKEN], 'GET /api/user/me': [200, ME], 'POST /api/user/logout': [204] })
  await freshStore().login({ loginId: 'jiho', password: 'pw' }, true)
  assert.equal(kept.get('meetingpeek.token'), 'jwt-1')
  assert.equal(memory.has('meetingpeek.token'), false)

  memory.clear() // 탭을 닫았다가 다시 연 상태
  const reopened = freshStore()
  await reopened.restore()
  assert.equal(reopened.isLoggedIn, true)
  await reopened.logout()
  assert.equal(kept.size, 0)
})

test('구글 로그인도 로그인 유지 선택을 따르고, 고르지 않으면 이 탭에만 둔다', async () => {
  serve({ 'POST /api/user/login/google/exchange': [200, TOKEN], 'GET /api/user/me': [200, ME] })
  const auth = freshStore()
  auth.rememberKeep(true)
  await auth.exchangeGoogle()
  assert.equal(kept.get('meetingpeek.token'), 'jwt-1')
  auth.rememberKeep(false)
  await auth.exchangeGoogle()
  assert.equal(kept.size, 0)
  assert.equal(memory.get('meetingpeek.token'), 'jwt-1')
})

test('만료된 탭을 정리해도 다른 탭이 새로 저장한 로그인은 남긴다', () => {
  kept.set('meetingpeek.token', 'old')
  const auth = freshStore()
  kept.set('meetingpeek.token', 'new')
  auth.clear()
  assert.equal(kept.get('meetingpeek.token'), 'new')
})

test('localStorage를 쓸 수 없으면 이 탭에만 로그인한다', async () => {
  serve({ 'POST /api/user/login': [200, TOKEN], 'GET /api/user/me': [200, ME] })
  const original = globalThis.localStorage
  const blocked = () => { throw new Error('blocked') }
  globalThis.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked }
  try {
    const auth = freshStore()
    await auth.login({ loginId: 'jiho', password: 'pw' }, true)
    assert.equal(auth.isLoggedIn, true)
    assert.equal(memory.get('meetingpeek.token'), 'jwt-1')
  } finally {
    globalThis.localStorage = original
  }
})

test('두 가입과 구글 연결, 구글 교환은 정해진 값만 보내고 모두 로그인 상태가 된다', async () => {
  const form = { loginId: 'jiho', password: 'abcd1234', confirmPassword: 'abcd1234', nickname: '지호' }
  const cases = [
    ['signupLocal', '/api/user/signup/local', { loginId: 'jiho', password: 'abcd1234', nickname: '지호' }],
    ['signupGoogle', '/api/user/signup', { loginId: 'jiho', nickname: '지호' }],
    ['linkGoogle', '/api/user/login/google/link', { loginId: 'jiho', password: 'abcd1234' }],
    ['exchangeGoogle', '/api/user/login/google/exchange', undefined],
  ]
  for (const [action, path, body] of cases) {
    memory.clear()
    serve({ [`POST ${path}`]: [200, TOKEN], 'GET /api/user/me': [200, ME] })
    const auth = freshStore()
    await auth[action](form)
    assert.equal(calls[0].path, path)
    assert.deepEqual(calls[0].body, body)
    assert.equal(auth.isLoggedIn, true)
  }
})

test('구글 연결이 거절되면 로그인하지 않고 오류를 넘긴다', async () => {
  serve({ 'POST /api/user/login/google/link': [409, { code: 'GOOGLE_ALREADY_LINKED', message: '이미 다른 구글 계정이 연결돼 있어요.' }] })
  const auth = freshStore()
  await assert.rejects(auth.linkGoogle({ loginId: 'jiho', password: 'pw' }), e => e.code === 'GOOGLE_ALREADY_LINKED')
  assert.equal(auth.isLoggedIn, false)
  assert.equal(auth.busy, false)
})

test('비밀번호가 없다고 알려 준 회원만 비밀번호 변경을 숨긴다', () => {
  const auth = freshStore()
  auth.user = { ...ME }
  assert.equal(auth.hasPassword, true)
  auth.user = { ...ME, hasPassword: false }
  assert.equal(auth.hasPassword, false)
})

test('/me가 실패하면 받은 토큰도 버린다', async () => {
  serve({ 'POST /api/user/login': [200, TOKEN], 'GET /api/user/me': [401, { code: 'UNAUTHORIZED', message: '다시 로그인해 주세요.' }] })
  const auth = freshStore()
  await assert.rejects(auth.login({ loginId: 'jiho', password: 'pw' }))
  assert.equal(auth.isLoggedIn, false)
  assert.equal(sessionStorage.getItem('meetingpeek.token'), null)
})

test('로그아웃은 서버가 실패해도 이 브라우저의 로그인을 지운다', async () => {
  serve({ 'POST /api/user/logout': [500, { code: 'X', message: 'x' }] })
  sessionStorage.setItem('meetingpeek.token', 'jwt-1')
  const auth = freshStore()
  auth.user = ME
  await auth.logout()
  assert.equal(calls[0].auth, 'Bearer jwt-1')
  assert.equal(auth.isLoggedIn, false)
  assert.equal(sessionStorage.getItem('meetingpeek.token'), null)
})

test('탈퇴하면 DELETE /me를 부르고 이 브라우저의 로그인을 지운다', async () => {
  serve({ 'DELETE /api/user/me': [204] })
  sessionStorage.setItem('meetingpeek.token', 'jwt-1')
  const auth = freshStore()
  auth.user = ME
  await auth.withdraw()
  assert.deepEqual(calls.map(c => [c.method, c.path, c.auth]), [['DELETE', '/api/user/me', 'Bearer jwt-1']])
  assert.equal(auth.isLoggedIn, false)
  assert.equal(sessionStorage.getItem('meetingpeek.token'), null)
  assert.equal(auth.busy, false)
})

test('탈퇴가 거절되면(방장, 네트워크) 로그인을 그대로 두고 오류를 넘긴다', async () => {
  serve({ 'DELETE /api/user/me': [409, { code: 'WORKSPACE_OWNER', message: '방장을 위임하거나 방을 삭제한 뒤 탈퇴해 주세요.' }] })
  sessionStorage.setItem('meetingpeek.token', 'jwt-1')
  const auth = freshStore()
  auth.user = ME
  await assert.rejects(auth.withdraw(), e => e.status === 409 && e.code === 'WORKSPACE_OWNER')
  assert.equal(auth.isLoggedIn, true)
  assert.equal(sessionStorage.getItem('meetingpeek.token'), 'jwt-1')

  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(auth.withdraw(), e => e.code === 'NETWORK_ERROR')
  assert.equal(auth.isLoggedIn, true)
  assert.equal(auth.busy, false)
})

test('가드: 저장된 토큰이 있으면 /me로 복구하고, 401이면 로그인 화면으로 보낸다', async () => {
  const protectedPage = { fullPath: '/canvas', meta: {} }

  serve({ 'GET /api/user/me': [200, ME] })
  sessionStorage.setItem('meetingpeek.token', 'jwt-1')
  assert.equal(await authGuard(protectedPage, freshStore()), true)

  serve({ 'GET /api/user/me': [401, { code: 'UNAUTHORIZED', message: '다시 로그인해 주세요.' }] })
  sessionStorage.setItem('meetingpeek.token', 'expired')
  const auth = freshStore()
  assert.deepEqual(await authGuard(protectedPage, auth), { name: 'login', query: { redirect: '/canvas' } })
  assert.equal(auth.token, null)
})

test('가드: 토큰이 없으면 서버를 부르지 않고, 로그인한 사람은 손님 화면에서 홈으로', async () => {
  serve({ 'GET /api/user/me': [200, ME] })
  const guest = freshStore()
  assert.deepEqual(await authGuard({ fullPath: '/', meta: {} }, guest), { name: 'login', query: {} })
  assert.equal(await authGuard({ fullPath: '/login', meta: { guest: true } }, guest), true)
  assert.equal(calls.length, 0)

  sessionStorage.setItem('meetingpeek.token', 'jwt-1')
  assert.equal(await authGuard({ fullPath: '/login', meta: { guest: true } }, freshStore()), '/')
})

test('돌아갈 주소는 앱 안의 경로만 허용한다', () => {
  assert.equal(safePath('/canvas?x=1'), '/canvas?x=1')
  assert.equal(safePath('//evil.example'), '/')
  assert.equal(safePath('https://evil.example'), '/')
  assert.equal(safePath(undefined), '/')

  const auth = freshStore()
  auth.rememberRedirect('/canvas')
  assert.equal(auth.takeRedirect(), '/canvas')
  assert.equal(auth.takeRedirect(), '/')
})

// 로그인한 상태에서 시작한다
function loggedInStore() {
  const auth = freshStore()
  auth.setToken('jwt-1')
  auth.user = { ...ME }
  return auth
}

test('닉네임을 바꾸면 서버가 돌려준 이름을 바로 반영한다', async () => {
  serve({ 'PATCH /api/user/me': [200, { ...ME, nickname: '새 지호' }] })
  const auth = loggedInStore()
  await auth.rename(' 새 지호 ')
  assert.deepEqual([calls[0].method, calls[0].auth, calls[0].body], ['PATCH', 'Bearer jwt-1', { nickname: '새 지호' }])
  assert.equal(auth.user.nickname, '새 지호')
  assert.equal(auth.busy, false)
})

test('닉네임 변경이 실패하면 원래 이름을 두고 오류를 넘긴다', async () => {
  serve({ 'PATCH /api/user/me': [400, { code: 'INVALID_REQUEST', message: '입력값을 확인해 주세요.' }] })
  const auth = loggedInStore()
  await assert.rejects(auth.rename('x'), e => e.status === 400)
  assert.equal(auth.user.nickname, '지호')
  assert.equal(auth.busy, false)
})

test('비밀번호 변경은 현재·새 비밀번호만 보내고 로그인을 유지한다', async () => {
  serve({ 'PATCH /api/user/me/password': [204] })
  const auth = loggedInStore()
  await auth.changePassword({ currentPassword: 'old pass', newPassword: 'abcd1234' })
  assert.deepEqual([calls[0].method, calls[0].body], ['PATCH', { currentPassword: 'old pass', newPassword: 'abcd1234' }])
  assert.equal(auth.isLoggedIn, true)
})

test('현재 비밀번호가 틀리면 폼에 서버 문구를 띄우고 그 칸을 표시한다', async () => {
  serve({ 'PATCH /api/user/me/password': [400, { code: 'INVALID_CURRENT_PASSWORD', message: '현재 비밀번호를 확인해 주세요.' }] })
  const auth = loggedInStore()
  const form = useAuthForm(['currentPassword', 'newPassword', 'confirmPassword'])
  await form.submit(() => undefined, () => auth.changePassword({ currentPassword: 'wrong', newPassword: 'abcd1234' }))
  assert.equal(form.error.value, '현재 비밀번호를 확인해 주세요.')
  assert.equal(form.isInvalid('currentPassword'), true)
  assert.equal(form.isInvalid('newPassword'), false)
  assert.equal(auth.isLoggedIn, true)
})
