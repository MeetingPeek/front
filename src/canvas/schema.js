// 요소 종류별 속성표. 기본값, 값 검사, DB data(JSONB) 변환이 모두 이 표를 본다.
//
// 속성을 하나 추가하려면:
//   1. 아래 SCHEMA의 해당 종류에 한 줄 넣는다.
//   2. 화면(CanvasView의 textStyle 등)에서 그 값을 쓴다.
// 이미 저장된 요소에 새 속성이 없으면 기본값으로 채워지므로 옛 데이터를 고칠 필요가 없다.

// 색은 hex가 아니라 이름으로 저장한다. 디자인 색을 바꿔도 저장된 데이터는 그대로 둘 수 있다.
export const COLORS = {
  ink: '#0a1831',
  white: '#ffffff',
  yellow: '#ffdf75',
  blue: '#69bcf5',
  green: '#a8e7ca',
  pink: '#ffbdc7',
  none: 'transparent',
}
export const FILLS = ['yellow', 'blue', 'green', 'pink', 'white', 'none']
export const TEXT_COLORS = ['ink', 'white', 'yellow', 'blue', 'green', 'pink']
export const TEXT_ALIGNS = ['left', 'center', 'right']
export const FONT_SIZE = { min: 12, max: 72 }
export const TABLE_LIMITS = { rows: 10, columns: 10, cellLength: 200, totalLength: 8000 }
export const TABLE_CELL_MIN = { width: 56, height: 30 }

export const emptyCells = (rows = 3, columns = 3) =>
  Array.from({ length: rows }, () => Array(columns).fill(''))

export const tableTextLength = cells =>
  cells.reduce((total, row) => total + row.reduce((length, cell) => length + cell.length, 0), 0)

function tableTracks(tracks) {
  return Array.isArray(tracks) && tracks.length <= TABLE_LIMITS.rows
    && tracks.every(value => Number.isFinite(value) && value > 0 && value <= 1_000_000)
}

function tableCells(cells) {
  if (!Array.isArray(cells) || !cells.length || cells.length > TABLE_LIMITS.rows) return false
  const columns = cells[0]?.length
  return Number.isInteger(columns) && columns > 0 && columns <= TABLE_LIMITS.columns
    && cells.every(row => Array.isArray(row) && row.length === columns
      && row.every(cell => typeof cell === 'string' && cell.length <= TABLE_LIMITS.cellLength && !cell.includes('\0')))
    && tableTextLength(cells) <= TABLE_LIMITS.totalLength
}

// --- 값 검사 ---
const finite = v => Number.isFinite(v)
const size = v => Number.isFinite(v) && v >= 0
const string = v => typeof v === 'string'
const oneOf = list => v => list.includes(v)
const fontSize = v => Number.isFinite(v) && v >= FONT_SIZE.min && v <= FONT_SIZE.max
const pointList = v => Array.isArray(v) && v.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))

const layer = v => Number.isInteger(v) && Math.abs(v) <= 1_000_000
// 화살표 연결(links.js). 확정 전 도형은 임시 ID(문자열)일 수 있다.
const ratio = v => Number.isFinite(v) && v >= 0 && v <= 1
const link = v => v === null || (typeof v === 'object' && (Number.isInteger(v.elementId) || typeof v.elementId === 'string') && ratio(v.x) && ratio(v.y))

const prop = (fallback, check) => ({ fallback, check })

// 모든 요소: 왼쪽 위 기준 위치와 크기, 앞뒤 순서(layers.js)
const BOX = {
  x: prop(0, finite),
  y: prop(0, finite),
  width: prop(0, size),
  height: prop(0, size),
  z: prop(0, layer),
}

// 글자를 담는 요소: 내용과 글자 모양
const WRITING = (defaultSize, defaultAlign) => ({
  text: prop('', string),
  fontSize: prop(defaultSize, fontSize),
  textAlign: prop(defaultAlign, oneOf(TEXT_ALIGNS)),
  textColor: prop('ink', oneOf(TEXT_COLORS)),
})

// 선 요소: 박스 원점 기준 상대 좌표 점들
const LINE = {
  points: prop([], pointList),
}

export const SCHEMA = {
  memo: { ...BOX, ...WRITING(19, 'center'), fill: prop('yellow', oneOf(FILLS)) },
  text: { ...BOX, ...WRITING(20, 'left') },
  table: { ...BOX, width: prop(312, size), height: prop(132, size),
    cells: prop(emptyCells(), tableCells), columnWidths: prop([], tableTracks), rowHeights: prop([], tableTracks) },
  rect: { ...BOX, fill: prop('white', oneOf(FILLS)) },
  ellipse: { ...BOX, fill: prop('white', oneOf(FILLS)) },
  diamond: { ...BOX, fill: prop('white', oneOf(FILLS)) },
  arrow: { ...BOX, ...LINE, startLink: prop(null, link), endLink: prop(null, link) },
  stroke: { ...BOX, ...LINE },
}

export const ELEMENT_TYPES = Object.keys(SCHEMA)

// 배열(points)과 객체(화살표 연결)는 깊게 복사한다. op나 다른 요소와 같은 배열을 나눠 쓰지 않기 위해서다.
export const clone = v => {
  if (Array.isArray(v)) return v.map(clone)
  return v && typeof v === 'object' ? { ...v } : v
}

export function defaultsFor(type) {
  return Object.fromEntries(Object.entries(SCHEMA[type]).map(([key, p]) => [key, clone(p.fallback)]))
}

// 그 종류에 없는 속성이나 맞지 않는 값이 하나라도 있으면 오류를 낸다.
export function checkProps(type, values, where) {
  const schema = SCHEMA[type]
  for (const [key, value] of Object.entries(values)) {
    if (!schema[key]) throw new Error(`${where}: ${type}에는 ${key} 속성이 없습니다`)
    if (!schema[key].check(value)) throw new Error(`${where}: ${key} 값이 올바르지 않습니다 (${JSON.stringify(value)})`)
  }
}
