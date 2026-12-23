// 채팅 글 표시 규칙: 모든 메시지에 쓰는 가벼운 마크다운과 피크 근거 라벨 정리.
import { h } from 'vue'

const BOLD = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g
const LIST_ITEM = /^\s*[-*•]\s+(.*)$/
const HEADING = /^ {0,3}#{1,6}\s+(\S.*)$/

function inline(text) {
  const tokens = []
  let last = 0
  for (const match of text.matchAll(BOLD)) {
    if (match.index > last) tokens.push({ text: text.slice(last, match.index), bold: false })
    tokens.push({ text: match[1], bold: true })
    last = match.index + match[0].length
  }
  if (last < text.length) tokens.push({ text: text.slice(last), bold: false })
  return tokens
}

// 제목, 문단, 목록으로 나눈다. 짝이 안 맞는 ** 같은 것은 글자 그대로 둔다.
export function parsePeekText(content) {
  const blocks = []
  let current = null
  for (const line of content.split(/\r?\n/)) {
    const heading = line.match(HEADING)
    if (heading) {
      blocks.push({ type: 'heading', lines: [inline(heading[1])] })
      current = null
      continue
    }
    const item = line.match(LIST_ITEM)
    const type = !line.trim() ? null : item ? 'list' : 'text'
    if (type && current?.type !== type) blocks.push(current = { type, lines: [] })
    if (type) current.lines.push(inline(item ? item[1] : line))
    else current = null
  }
  return blocks
}

const renderTokens = tokens => tokens.map(token => (token.bold ? h('strong', token.text) : token.text))

// 메시지 글. 제목은 화면의 제목 구조에 끼어들지 않게 문단으로 그린다. 문자열은 모두 텍스트 노드로만 들어가므로 HTML이 섞여도 글자로 보인다.
export const PeekText = ({ content }) => h('div', { class: 'peek-text' }, parsePeekText(content).map(block => (
  block.type === 'list'
    ? h('ul', block.lines.map(line => h('li', renderTokens(line))))
    : h('p', block.type === 'heading' ? { class: 'peek-heading' } : null, block.lines.flatMap((line, i) => [...(i ? [h('br')] : []), ...renderTokens(line)]))
)))
PeekText.props = { content: { type: String, required: true } }

// 근거 라벨. ai의 app/timeline.py가 LLM 입력용으로 만든 한 줄이 그대로 올 수 있다. 240자에서 잘려 있기도 하다.
//   [#3 03:13 성민둘] 메모 생성(el=5): "내용" / x=10, y=20 / width=180 / textColor="ink"
// 시각은 서버 기준(UTC)이라 화면의 시각과 어긋나므로 보여 주지 않는다.
const HEADER = /^\[#\d+( \d{2}:\d{2})? ([^\n]*?)\] ([\s\S]*)$/
const CHAT = /^채팅(?:\(msg=\d+\))?: "([\s\S]*)$/
const CHANGE = /^(\S+) (생성|수정|삭제)(\(el=\d+\))?(?:: ([\s\S]*))?$/
const EVENT_TYPE = /^[A-Z]+(?:_[A-Z]+)+(?:\(|:|$)/
const ACTIONS = { 생성: '추가', 수정: '수정', 삭제: '삭제' }

// 내부 속성만으로 된 조각: x=10, y=20 / width=180 / textAlign="center" / 시작 연결=el 3 / columnWidths=[1, 2]
const VALUE = String.raw`(?:-?[\d.]+|"[^"]*"?|\[[^\]]*\]?|\{[^}]*\}?|항목 \d+개|el \S+|연결 해제|[A-Za-z][\w-]*|#[0-9a-fA-F]+)?`
const KEYS = 'x|y|width|height|fontSize|textAlign|textColor|fill|el|msg|columnWidths|rowHeights|startLink|endLink|배경|시작 연결|끝 연결'
const PAIR = `(?:${KEYS})=${VALUE}`
const ATTRIBUTES = new RegExp(`^(?:${PAIR}(?:,\\s*${PAIR})*,?|좌표 \\d+개|빈 표)$`)
// 본문을 닫는 따옴표: 끝이거나 뒤에 내부 속성이 이어진다. 본문 안의 따옴표와 구분한다.
const TEXT_END = /"(?=\s*$| \/ (?:[A-Za-z]\w*(?:=|$)|배경|시작 연결|끝 연결|좌표 \d|표 셀:|빈 표|$)| \/?$)/

const visibleParts = text => text.split(' / ').filter(part => !ATTRIBUTES.test(part.trim())).join(' / ')
const personName = name => (/^사용자#\d+$/.test(name) ? '이전 멤버' : name)

// 글이 없는 수정은 무엇이 바뀌었는지만 말로 알려 준다.
function describeChange(detail) {
  const has = keys => new RegExp(`(?:^|[ ,])(?:${keys})=`).test(detail)
  const changed = [
    has('x|y') && '위치',
    has('width|height|columnWidths|rowHeights') && '크기',
    has('배경|fill|textColor|fontSize|textAlign') && '모양',
    has('시작 연결|끝 연결|startLink|endLink') && '연결',
  ].filter(Boolean)
  return changed.length ? changed.join('·') + ' 변경' : ''
}

function describe(detail) {
  const chat = detail.match(CHAT)
  // 채팅은 따옴표 안이 전부 사람이 쓴 말이다. x=3 같은 글자가 있어도 지우지 않는다.
  if (chat) return { action: '채팅', text: chat[1].replace(/"$/, '').trim() }

  const change = detail.match(CHANGE)
  if (!change) return null
  const [, label, verb, , rest = ''] = change
  const action = `${/^[A-Z_]+$/.test(label) ? '요소' : label} ${ACTIONS[verb]}`
  const quoted = rest.match(/^(?:표 셀: )?"([\s\S]*)$/)
  if (quoted) {
    const end = verb === '삭제' ? quoted[1].search(/"$/) : quoted[1].search(TEXT_END)
    return { action, text: (end < 0 ? quoted[1] : quoted[1].slice(0, end)).trim() }
  }
  return { action, text: verb === '수정' ? describeChange(rest) : '' }
}

// { meta: '성민둘 · 메모 추가', text: '내용' }. 이미 읽기 좋은 라벨은 meta 없이 그대로 돌려준다.
export function sourceLabel(label) {
  const raw = String(label ?? '').trim()
  const header = raw.match(HEADER)
  const detail = header ? header[3] : raw
  const internal = /^(?:채팅\(msg=\d+\)|\S+ (?:생성|수정|삭제)\(el=\d+\))/.test(detail)
  const event = header || internal ? describe(detail) : null
  if (event) return { meta: [header && personName(header[2]), event.action].filter(Boolean).join(' · '), text: event.text }

  // 처음 보는 형식: 머리말과 내부 속성 조각만 걷어 낸다. 시각 없는 [#3 ...]는 사람이 쓴 말일 수 있어 그대로 둔다.
  const known = Boolean(header?.[1])
  if (known && EVENT_TYPE.test(detail)) return { meta: personName(header[2]), text: '보드 변경' }
  const text = visibleParts((known ? detail : raw).replace(/\s*\((?:el|msg)=\d+\)/g, '')).trim()
  return { meta: known ? personName(header[2]) : '', text: text || '회의 기록 보기' }
}
