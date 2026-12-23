// 닉네임에 보이는 글자가 있는지와, 없을 때 대신 보여 줄 이름.
// 입력 검사(auth/rules.js)와 화면 표시가 같은 기준을 쓴다. 서버의 기준은 back AuthService.normalizeNickname이다.

// 글자, 숫자, 문장 부호, 기호(이모지 포함)가 보이는 문자다. 공백, 제어·포맷 문자, 홀로 있는 결합 문자는 들지 않는다.
// 한글 채움 문자와 빈 점자는 글자·기호로 분류되지만 보이지 않아서 따로 뺀다.
const VISIBLE = /(?![\u115F\u1160\u3164\uFFA0\u2800])[\p{L}\p{N}\p{P}\p{S}]/u

export const hasVisibleText = text => VISIBLE.test(text ?? '')

// 이미 저장된 빈 닉네임이나 투명 닉네임은 @아이디로, 아이디도 모르면 '이름 없음'으로 보여 준다.
export function displayNickname(nickname, loginId) {
  if (hasVisibleText(nickname)) return nickname
  return hasVisibleText(loginId) ? `@${loginId}` : '이름 없음'
}

// 서버 목록의 닉네임을 화면용으로 바꾼다. 목록을 받는 API 함수에서 한 번만 부른다.
export const withDisplayNickname = item => ({ ...item, nickname: displayNickname(item.nickname, item.loginId) })

// 아바타에 넣는 이름 끝 두 글자. 투명 문자는 건너뛰고, 여러 코드로 된 이모지는 한 글자로 센다.
const segmenter = globalThis.Intl?.Segmenter && new Intl.Segmenter('ko', { granularity: 'grapheme' })
const lettersOf = name => segmenter ? Array.from(segmenter.segment(name), part => part.segment) : [...name]
export const nicknameInitials = name => lettersOf(name).filter(hasVisibleText).slice(-2).join('')

// 여러 이름을 한 줄에 늘어놓을 때 긴 이름은 앞부분만 보여 준다.
export function shortNickname(name, max = 12) {
  const letters = lettersOf(name)
  return letters.length > max ? letters.slice(0, max).join('') + '…' : name
}
