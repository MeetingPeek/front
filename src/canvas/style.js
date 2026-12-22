// 고른 요소들의 색과 글씨 크기 바꾸기. 배경(fill)은 메모·사각형·원·마름모, 글자색(textColor)과 크기(fontSize)는 메모·텍스트만 가진다(schema.js).
// 선(화살표, 펜)은 색이 없다.
import { FILLS, SCHEMA, TEXT_COLORS } from './schema.js'

// 글씨 크기는 네 단계로 고른다. 기본 크기(메모 19, 텍스트 20)는 '보통'으로 읽는다.
export const TEXT_SIZES = [
  { value: 14, name: '작게' },
  { value: 20, name: '보통' },
  { value: 32, name: '크게' },
  { value: 48, name: '아주 크게' },
]
export const STYLE_OPTIONS = { fill: FILLS, textColor: TEXT_COLORS, fontSize: TEXT_SIZES.map(s => s.value) }
export const COLOR_NAMES = { ink: '검정', white: '흰색', yellow: '노랑', blue: '파랑', green: '초록', pink: '분홍', none: '없음' }

export const supports = (el, prop) => Boolean(el && SCHEMA[el.type]?.[prop])

const nearestSize = size => STYLE_OPTIONS.fontSize.reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a))
const valueOf = (el, prop) => (prop === 'fontSize' ? nearestSize(el.fontSize) : el[prop])

// 고른 요소 중 이 속성을 가진 것들의 값. 모두 같으면 그 값, 섞여 있으면 null, 가진 요소가 없으면 undefined.
export function commonValue(elements, prop) {
  const values = [...new Set(elements.filter(el => supports(el, prop)).map(el => valueOf(el, prop)))]
  if (!values.length) return undefined
  return values.length === 1 ? values[0] : null
}

// 서버로 보낼 수정 목록. 이 속성이 없거나 이미 같은 값인 요소는 뺀다. 되돌리기를 위해 바꾸기 전 값도 함께 준다.
export function styleChanges(elements, prop, value) {
  if (!STYLE_OPTIONS[prop]?.includes(value)) return []
  return elements
    .filter(el => supports(el, prop) && valueOf(el, prop) !== value)
    .map(el => ({ id: el.id, changes: { [prop]: value }, before: { [prop]: el[prop] } }))
}
