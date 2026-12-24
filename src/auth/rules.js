// 아이디와 비밀번호 입력 규칙. 새 규칙은 가입과 비밀번호 변경에만 적용하고, 로그인은 예전 규칙으로 만든 계정도 들어올 수 있게 둡니다.
// 화면 검증은 안내용이라 우회할 수 있습니다. 같은 규칙을 back 가입 API에서도 검사해야 합니다.
import { hasVisibleText } from '../app/nickname.js'

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/
const NOT_ASCII = /[^\x21-\x7e]/g // 영문, 숫자, 특수문자를 뺀 나머지(공백 포함)

// 입력칸 정리 함수는 { value: 남길 값, hint: 칸 아래 안내 }를 돌려줍니다.
export function cleanPassword(raw) {
  const value = raw.replace(NOT_ASCII, '')
  let hint = ''
  if (HANGUL.test(raw)) hint = '한글은 쓸 수 없어요. 영어로 입력해 주세요.'
  else if (/[^\x21-\x7e\s]/.test(raw)) hint = '영문, 숫자, 특수문자만 쓸 수 있어요.'
  else if (value !== raw) hint = '공백은 쓸 수 없어서 뺐어요.'
  return { value, hint }
}

// 대소문자만 다른 아이디가 생기지 않게 소문자로 맞춥니다.
export function cleanLoginId(raw) {
  const { value, hint } = cleanPassword(raw)
  return { value: value.toLowerCase(), hint }
}

const keyboardHint = raw => (HANGUL.test(raw) ? '한글이 입력됐어요. 영어라면 한/영 키를 확인해 주세요.' : '')

export const checkLoginId = raw => ({ value: raw.replace(/\s/g, ''), hint: keyboardHint(raw) })
// 비밀번호는 공백을 넣어 가입한 계정이 있을 수 있어 고치지 않습니다.
export const checkPassword = raw => ({ value: raw, hint: keyboardHint(raw) })

function passwordProblem(password, field) {
  if (password.length < 8) return ['비밀번호는 8자 이상으로 정해 주세요.', [field]]
  if (password.length > 72) return ['비밀번호는 72자까지 쓸 수 있어요.', [field]]
}

export function nicknameProblem(nickname) {
  if (!nickname.trim()) return ['닉네임을 입력해 주세요.', ['nickname']]
  if (/\p{Cc}/u.test(nickname)) return ['닉네임에는 줄바꿈이나 탭 같은 문자를 쓸 수 없어요.', ['nickname']]
  if (!hasVisibleText(nickname)) return ['보이지 않는 문자만으로는 닉네임을 만들 수 없어요.', ['nickname']]
  if (nickname.trim().length > 100) return ['닉네임은 100자까지 쓸 수 있어요.', ['nickname']]
}

function loginIdProblem(loginId) {
  if (loginId.length < 4 || loginId.length > 20) return ['아이디는 4~20자로 정해 주세요.', ['loginId']]
}

// 아이디 가입 폼 검증. 문제가 있으면 [message, fields]를 돌려줍니다.
export function signupProblem({ loginId, password, confirmPassword, nickname }) {
  const problem = loginIdProblem(loginId) ?? passwordProblem(password, 'password')
  if (problem) return problem
  if (password !== confirmPassword) return ['비밀번호가 서로 달라요. 다시 확인해 주세요.', ['confirmPassword']]
  return nicknameProblem(nickname)
}

// 구글 가입 폼 검증. 비밀번호는 받지 않습니다.
export function googleSignupProblem({ loginId, nickname }) {
  return nicknameProblem(nickname) ?? loginIdProblem(loginId)
}

// 구글 가입에서 미리 채워 주는 아이디. 이메일을 짐작할 수 없게 구글 정보는 쓰지 않습니다.
export function suggestLoginId() {
  return `peek${100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000}`
}

// 비밀번호 변경 폼 검증. 현재 비밀번호는 예전 규칙으로 만들었을 수 있어 비었는지만 봅니다.
export function passwordChangeProblem({ currentPassword, newPassword, confirmPassword }) {
  if (!currentPassword.trim()) return ['현재 비밀번호를 입력해 주세요.', ['currentPassword']]
  const problem = passwordProblem(newPassword, 'newPassword')
  if (problem) return problem
  if (newPassword !== confirmPassword) return ['새 비밀번호가 서로 달라요. 다시 확인해 주세요.', ['confirmPassword']]
}
