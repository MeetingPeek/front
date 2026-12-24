// 인증 API 호출은 이 파일에만 모읍니다. 경로와 응답은 back docs/auth.md 기준입니다.
// 토큰 응답: { accessToken, tokenType: 'Bearer', expiresIn: 43200 } (기본 12시간, back docs/auth.md)
import { apiUrl, request } from '../http.js'

// 구글 로그인과 가입은 fetch가 아니라 브라우저를 이 주소로 이동시켜 시작합니다.
// 인증이 끝나면 서버가 /auth/callback(기존 회원), /signup(신규), /login?error=google(실패)로 돌려보냅니다.
export const googleStartUrl = apiUrl('/api/user/login/google')

export function login({ loginId, password }) {
  return request('/api/user/login', { method: 'POST', body: { loginId, password } })
}

// 아이디로 가입. 구글 인증이 필요 없습니다.
export function signupLocal({ loginId, password, nickname }) {
  return request('/api/user/signup/local', { method: 'POST', body: { loginId, password, nickname } })
}

// 구글로 가입. 비밀번호는 없습니다.
// 아래 두 요청은 가입 세션 쿠키(signupSession)가 있어야 합니다. 없거나 10분이 지나면 SIGNUP_SESSION_INVALID.
export function signupGoogle({ loginId, nickname }) {
  return request('/api/user/signup', { method: 'POST', body: { loginId, nickname } })
}

// 이미 있는 아이디 계정에 방금 인증한 구글을 연결하고 로그인합니다. 다른 구글이 연결돼 있으면 409 GOOGLE_ALREADY_LINKED.
export function linkGoogle({ loginId, password }) {
  return request('/api/user/login/google/link', { method: 'POST', body: { loginId, password } })
}

// 기존 회원이 구글 인증 후 /auth/callback에서 한 번 호출합니다. 세션 유효 시간은 60초입니다.
export function exchangeGoogle() {
  return request('/api/user/login/google/exchange', { method: 'POST' })
}

// { userId, loginId, nickname, hasPassword }. 구글로만 가입한 회원은 hasPassword가 false입니다.
export function me(token) {
  return request('/api/user/me', { token })
}

export function logout(token) {
  return request('/api/user/logout', { method: 'POST', token })
}

// 닉네임 변경: 바뀐 { userId, loginId, nickname }을 돌려줍니다.
export function rename(token, nickname) {
  return request('/api/user/me', { method: 'PATCH', token, body: { nickname } })
}

// 비밀번호 변경: 성공하면 204. 현재 비밀번호가 다르면 400 INVALID_CURRENT_PASSWORD. 로그인은 유지됩니다.
export function changePassword(token, { currentPassword, newPassword }) {
  return request('/api/user/me/password', { method: 'PATCH', token, body: { currentPassword, newPassword } })
}

// 회원 탈퇴. 성공하면 204. 워크스페이스 방장이면 409 WORKSPACE_OWNER로 거절됩니다.
export function withdraw(token) {
  return request('/api/user/me', { method: 'DELETE', token })
}
