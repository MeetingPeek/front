import test from 'node:test'
import assert from 'node:assert/strict'
import { displayNickname, hasVisibleText, nicknameInitials, shortNickname, withDisplayNickname } from '../src/app/nickname.js'
import { nicknameProblem } from '../src/auth/rules.js'

const code = text => [...text].map(c => 'U+' + c.codePointAt(0).toString(16)).join(' ')
// back NicknameTests와 같은 목록
const INVISIBLE = ['\u00A0', '\u3000', '\u200B', '\u200C', '\u200D', '\uFEFF', '\u202E', '\u115F', '\u1160', '\u3164', '\uFFA0', '\u2800',
  '\u034F', '\u180E', '\uFE0F', '\u0301\u3164\u2800\uFE0F', ' \u3164 \u200B ']
const VISIBLE = ['지호 ABC 123', '👩‍💻', '👨‍👩‍👧', '❤️', 'e\u0301', '123', '😀', '...', '지\u200B호', '\u3164지호\u3164']

test('보이지 않는 문자만 있는 닉네임은 막는다', () => {
  for (const name of INVISIBLE) {
    assert.equal(hasVisibleText(name), false, code(name))
    assert.deepEqual(nicknameProblem(name)?.[1], ['nickname'], code(name))
  }
  assert.match(nicknameProblem('\u3164')[0], /보이지 않는 문자/)
  assert.match(nicknameProblem('  ')[0], /입력해 주세요/)
})

test('보이는 글자에 섞인 포맷 문자와 이모지 결합은 막지 않는다', () => {
  for (const name of VISIBLE) assert.equal(nicknameProblem(name), undefined, code(name))
})

test('줄바꿈 같은 제어 문자가 하나라도 있으면 막는다', () => {
  for (const name of ['\t닉', '닉\n', '가\u0000나', 'A\u0085B']) assert.match(nicknameProblem(name)?.[0] ?? '', /줄바꿈/, code(name))
})

test('보이지 않는 닉네임은 @아이디로, 아이디도 없으면 이름 없음으로 보여 준다', () => {
  assert.equal(displayNickname('지호', 'jiho'), '지호')
  assert.equal(displayNickname('\u3164', 'jiho'), '@jiho')
  for (const name of [...INVISIBLE, '', null, undefined]) assert.equal(displayNickname(name), '이름 없음')
  assert.deepEqual(withDisplayNickname({ userId: 5, nickname: '\u200B' }), { userId: 5, nickname: '이름 없음' })
})

test('아바타 글자는 뒤에 붙은 투명 문자를 건너뛰고 이모지를 자르지 않는다', () => {
  assert.equal(nicknameInitials('황성민'), '성민')
  assert.equal(nicknameInitials('지호\u3164\u200B\u2800'), '지호')
  assert.equal(nicknameInitials('가👨‍👩‍👧'), '가👨‍👩‍👧')
  for (const name of INVISIBLE) assert.ok(nicknameInitials(displayNickname(name)))
})

test('늘어놓는 이름은 12자를 넘을 때만 줄이고 이모지를 자르지 않는다', () => {
  assert.equal(shortNickname('가'.repeat(12)), '가'.repeat(12))
  assert.equal(shortNickname('가'.repeat(13)), '가'.repeat(12) + '…')
  assert.equal(shortNickname('👨‍👩‍👧'.repeat(13)), '👨‍👩‍👧'.repeat(12) + '…')
})
