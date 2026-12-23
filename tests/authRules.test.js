import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLoginId, checkPassword, cleanLoginId, cleanPassword, nicknameProblem, passwordChangeProblem, signupProblem } from '../src/auth/rules.js'

test('가입 입력은 한글과 공백을 빼고 이유를 알려 준다', () => {
  assert.equal(cleanLoginId('ji호ho').value, 'jiho')
  assert.match(cleanLoginId('ㅎ').hint, /영어로/)
  assert.deepEqual(cleanPassword(' my pass\t'), { value: 'mypass', hint: '공백은 쓸 수 없어서 뺐어요.' })
  assert.equal(cleanPassword('a😀é').value, 'a')
  assert.match(cleanPassword('é').hint, /영문, 숫자, 특수문자/)
})

test('특수문자는 그대로 두고, 아이디만 소문자로 바꾼다', () => {
  const symbols = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'
  assert.deepEqual(cleanPassword(symbols), { value: symbols, hint: '' })
  assert.deepEqual(cleanLoginId('Ji_Ho!'), { value: 'ji_ho!', hint: '' })
  assert.equal(cleanPassword('Ab1!').value, 'Ab1!')
})

test('로그인은 예전 한글 아이디와 공백 있는 비밀번호를 막지 않고 한글만 알려 준다', () => {
  assert.equal(checkLoginId(' 지호 ').value, '지호')
  assert.match(checkLoginId('지호').hint, /한\/영/)
  assert.deepEqual(checkPassword('my pass'), { value: 'my pass', hint: '' })
  assert.match(checkPassword('비번').hint, /한\/영/)
})

test('가입 길이 제한: 아이디 4~20자, 비밀번호 8~72자, 한글 닉네임 100자', () => {
  const form = { loginId: 'jiho', password: '12345678', nickname: '지호' }
  const fields = over => signupProblem({ ...form, ...over })?.[1]
  assert.equal(signupProblem(form), undefined)
  assert.equal(fields({ loginId: 'a'.repeat(20), password: 'a'.repeat(72), nickname: '가'.repeat(100) }), undefined)
  assert.deepEqual(fields({ loginId: 'abc' }), ['loginId'])
  assert.deepEqual(fields({ loginId: 'a'.repeat(21) }), ['loginId'])
  assert.deepEqual(fields({ password: '1234567' }), ['password'])
  assert.deepEqual(fields({ password: 'a'.repeat(73) }), ['password'])
  assert.deepEqual(fields({ nickname: '가'.repeat(101) }), ['nickname'])
})

test('비밀번호 변경: 현재 비밀번호, 새 비밀번호 8~72자, 확인 일치를 차례로 본다', () => {
  const form = { currentPassword: '예전 비번', newPassword: 'abcd1234', confirmPassword: 'abcd1234' }
  const fields = over => passwordChangeProblem({ ...form, ...over })?.[1]
  assert.equal(passwordChangeProblem(form), undefined, '예전 규칙의 현재 비밀번호도 막지 않는다')
  assert.deepEqual(fields({ currentPassword: ' ' }), ['currentPassword'])
  assert.deepEqual(fields({ newPassword: 'abcd123', confirmPassword: 'abcd123' }), ['newPassword'])
  assert.deepEqual(fields({ newPassword: 'a'.repeat(73), confirmPassword: 'a'.repeat(73) }), ['newPassword'])
  assert.equal(fields({ newPassword: 'a'.repeat(72), confirmPassword: 'a'.repeat(72) }), undefined)
  assert.deepEqual(fields({ confirmPassword: 'abcd1235' }), ['confirmPassword'])
})

test('닉네임은 비울 수 없고 앞뒤 공백을 뺀 100자까지다', () => {
  assert.deepEqual(nicknameProblem('  ')?.[1], ['nickname'])
  assert.equal(nicknameProblem(` ${'가'.repeat(100)} `), undefined)
  assert.deepEqual(nicknameProblem('가'.repeat(101))?.[1], ['nickname'])
})
