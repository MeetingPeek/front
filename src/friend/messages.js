// 친구 API 오류 코드를 화면 문구로 바꿉니다. 코드 목록은 back docs/friend.md 기준입니다.
// 서버 message는 개발용 설명일 수 있어서, 사용자에게는 여기 문구를 보여 줍니다.
const MESSAGES = {
  USER_NOT_FOUND: '그 아이디를 찾을 수 없어요.',
  FRIEND_REQUEST_CONFLICT: '이미 친구이거나 요청을 주고받은 상태예요.',
  FRIEND_REQUEST_NOT_FOUND: '이미 사라진 요청이에요.',
  FRIEND_REQUEST_ALREADY_PROCESSED: '이미 처리된 요청이에요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
}

// 친구 추가 창에서 쓰는 문구. 본인 아이디는 서버가 INVALID_REQUEST로 돌려줘서 먼저 걸러 냅니다.
export function sendErrorMessage(error, loginId, myLoginId) {
  if (loginId === myLoginId) return '내 아이디로는 친구 요청을 보낼 수 없어요.'
  if (error?.code === 'INVALID_REQUEST') return '아이디를 다시 확인해 주세요.'
  return messageFor(error)
}

export function messageFor(error) {
  return MESSAGES[error?.code] ?? '잠시 후 다시 시도해 주세요.'
}

// 목록을 다시 불러와야 화면이 서버와 맞는 오류들
export const STALE_CODES = ['FRIEND_REQUEST_NOT_FOUND', 'FRIEND_REQUEST_ALREADY_PROCESSED']
