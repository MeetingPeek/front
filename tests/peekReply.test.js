import test from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { PeekText, parsePeekText, sourceLabel } from '../src/chat/peekReply.js'

const render = async content => (await renderToString(createSSRApp({ render: () => h(PeekText, { content }) })))
  .replace(/<!--.*?-->/g, '')
const INTERNAL = /\b(?:x|y|width|height|fontSize|textAlign|textColor|el|msg)=|배경=|\[#/

test('굵은 글씨, 목록, 줄바꿈을 기호 없이 그린다', async () => {
  assert.equal(await render('**결정**했어요.\n다음 줄\n\n- 첫째 **일**\n- 둘째'),
    '<div class="peek-text"><p><strong>결정</strong>했어요.<br>다음 줄</p><ul><li>첫째 <strong>일</strong></li><li>둘째</li></ul></div>')
})

test('문단 바로 뒤의 목록과 CRLF도 나눈다', () => {
  assert.deepEqual(parsePeekText('할 일\r\n- 하나\r\n끝').map(b => b.type), ['text', 'list', 'text'])
})

test('제목은 기호 없이 따로 그리고 해시태그는 그대로 둔다', async () => {
  assert.equal(await render('## 운영 **안내**\n본문\n#태그 #3'),
    '<div class="peek-text"><p class="peek-heading">운영 <strong>안내</strong></p><p>본문<br>#태그 #3</p></div>')
})

test('HTML과 스크립트는 글자로만 보인다', async () => {
  const html = await render('<script>alert(1)</script>\n- **<img src=x onerror=alert(1)>**')
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('<strong>&lt;img src=x onerror=alert(1)&gt;</strong>'))
  assert.doesNotMatch(html, /<script|<img/)
})

test('마크다운이 아닌 기호는 그대로 둔다', async () => {
  for (const text of ['2 ** 3 = 8', '**닫지 않음', '-5도', '3 - 1', '****']) {
    assert.equal(await render(text), `<div class="peek-text"><p>${text}</p></div>`)
  }
})

test('원시 근거 라벨에서 사람, 한 일, 내용만 남긴다', () => {
  const cases = [
    ['[#3 03:13 성민둘] 메모 생성(el=5): "로그인 정리" / x=10.5, y=-20 / 배경=yellow / width=180 / height=120 / fontSize=19 / textAlign="center" / textColor="ink"',
      '성민둘 · 메모 추가', '로그인 정리'],
    ['[#4 03:14 성민둘] 채팅(msg=12): "금요일에 배포해요"', '성민둘 · 채팅', '금요일에 배포해요'],
    ['[#5 사용자#8] 메모 수정(el=5): x=1, y=2 / width=200', '이전 멤버 · 메모 수정', '위치·크기 변경'],
    ['[#6 03:15 성민둘] 메모 수정(el=5): textColor="blue"', '성민둘 · 메모 수정', '모양 변경'],
    ['[#7 03:15 성민둘] 텍스트 삭제(el=5): "지운 글"', '성민둘 · 텍스트 삭제', '지운 글'],
    ['[#8 03:15 성민둘] 표 생성(el=6): 표 셀: "1행: 이름 | 일 / 2행: 민 | 배포" / x=1, y=2 / columnWidths=[1, 2]',
      '성민둘 · 표 추가', '1행: 이름 | 일 / 2행: 민 | 배포'],
    ['[#9 03:15 성민둘] 화살표 생성(el=7): x=1, y=2 / 시작 연결=el 3 / 끝 연결=el 4', '성민둘 · 화살표 추가', ''],
    ['[#9 03:15 성민둘] 화살표 수정(el=7): 시작 연결=연결 해제', '성민둘 · 화살표 수정', '연결 변경'],
    ['[#10 03:15 성민둘] NEW_EVENT(el=7): x=1, y=2 / foo="bar"', '성민둘', '보드 변경'],
    ['메모 생성(el=5): "머리말 없음" / x=1, y=2', '메모 추가', '머리말 없음'],
    ['[#11 03:15 성민둘] 할 일 / x=1, y=2 / width=3', '성민둘', '할 일'],
  ]
  for (const [raw, meta, text] of cases) {
    assert.deepEqual(sourceLabel(raw), { meta, text }, raw)
    assert.doesNotMatch(meta + text, INTERNAL)
  }
})

test('어디에서 잘린 원시 라벨이라도 내부 속성을 보이지 않는다', () => {
  const raw = '[#3 03:13 성민둘] 메모 생성(el=5): "로그인" / x=10, y=20 / 배경=yellow / width=180 / textAlign="center" / textColor="ink"'
  for (let length = raw.indexOf('"') + 1; length <= raw.length; length++) {
    const { meta, text } = sourceLabel(raw.slice(0, length))
    assert.equal(meta, '성민둘 · 메모 추가')
    assert.ok('로그인'.startsWith(text), raw.slice(0, length) + ' → ' + text)
  }
})

test('사람이 쓴 말은 속성처럼 생겼어도 지우지 않는다', () => {
  const said = 'width=100 / "x=3"으로 하자\n둘째 줄'
  assert.equal(sourceLabel(`[#4 03:14 성민둘] 채팅(msg=12): "${said}"`).text, said)
  assert.equal(sourceLabel('[#4 03:14 성민둘] 메모 생성(el=1): "그는 "좋다" / 나는 싫다" / x=1, y=2').text, '그는 "좋다" / 나는 싫다')
})

test('읽기 좋은 라벨은 그대로 둔다', () => {
  for (const label of ['성민둘: 금요일에 배포해요', '메모 “로그인 정리”', '메모 수정: 로그인 / 회원가입', '[공지] 회의는 3시',
    '[#3 결정] 배포는 금요일', '디자인 / 개발 / 배포', '매출 목표=100억으로', 'width=100으로 맞추자', '<b>태그</b>']) {
    assert.deepEqual(sourceLabel(label), { meta: '', text: label })
  }
})
