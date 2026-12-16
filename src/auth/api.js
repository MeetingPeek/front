// 인증 API 호출은 이 파일에만 모읍니다.
// TODO: 12/17 API 규격 합의 후 교체. 지금은 서버 없이 지연 후 성공/실패를 돌려주는 mock입니다.
// 엔드포인트 경로, 응답 형식, 토큰 방식은 아직 정하지 않았습니다. 교체할 때도 화면과 스토어가
// 아래 함수 이름과 "성공하면 값 반환, 실패하면 AuthError throw" 약속만 쓰도록 유지하면 됩니다.
//
// mock 규칙 (시연과 확인용)
// - 로그인: 비밀번호가 'wrong'이면 실패, 그 밖에는 아무 값이나 예시 계정으로 로그인
// - 구글: 항상 처음 가입하는 예시 계정으로 취급해 추가 정보 입력 화면으로 보냄
// - 가입: 아이디 'jiho'는 이미 쓰는 아이디로 취급

const MOCK_DELAY = 600
const MOCK_GOOGLE_EMAIL = 'seoyun@example.com'

export class AuthError extends Error {
  // fields: 오류를 표시할 입력칸 이름들
  constructor(message, fields = []) {
    super(message)
    this.name = 'AuthError'
    this.fields = fields
  }
}

const wait = (ms = MOCK_DELAY) => new Promise(resolve => setTimeout(resolve, ms))

export async function loginWithPassword({ userid, password }) {
  await wait()
  if (password === 'wrong') {
    throw new AuthError('아이디 또는 비밀번호가 맞지 않아요.', ['userid', 'password'])
  }
  return { userid, nickname: '이서윤' }
}

// 구글 인증을 마친 뒤의 결과. 이미 가입한 계정이면 user, 처음이면 가입에 쓸 이메일을 돌려줍니다.
export async function loginWithGoogle() {
  await wait()
  return { isNew: true, email: MOCK_GOOGLE_EMAIL }
}

export async function completeGoogleSignup({ userid, password, nickname }) {
  await wait()
  if (userid.toLowerCase() === 'jiho') {
    throw new AuthError('이미 쓰고 있는 아이디예요.', ['userid'])
  }
  return { userid, nickname }
}

export async function logout() {
  await wait(200)
}
