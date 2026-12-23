// 버린 아이디어 찾기. 회의 기록의 삭제 이벤트에서 되살릴 만한 요소를 꺼낸다. AI를 부르지 않는다.
import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { screenType } from '../canvas/events.js'
import { SCHEMA } from '../canvas/schema.js'
import { usePeek } from './store.js'

const NAMES = { memo: '메모', text: '텍스트', table: '표', rect: '사각형', ellipse: '원', diamond: '마름모', arrow: '화살표' }

function typeOf(before) {
  try { return screenType(before.type) } catch { return null }
}

// 삭제 이벤트 하나를 카드로 바꾼다. 펜, 빈 도형과 메모, 연결 없는 화살표는 되살릴 뜻이 없어 null이다(ai의 deletedItems와 같은 기준).
function cardOf(event) {
  const before = event?.type === 'ELEMENT_DELETE' ? event.payload?.before : null
  const type = before && typeOf(before)
  if (!type || type === 'stroke') return null
  const data = before.data ?? {}
  const cells = Array.isArray(data.cells) ? data.cells.flat().map(cell => String(cell).trim()).filter(Boolean) : []
  const text = (data.text ?? '').trim() || cells.join(' · ')
  if (!text && !(type === 'arrow' && (data.startLink || data.endLink))) return null
  return {
    seq: event.seq, elementId: event.el, type, fill: data.fill ?? SCHEMA[type].fill?.fallback ?? null,
    label: text || NAMES[type], actorId: event.who, at: event.at, event,
  }
}

// 최근에 지운 것부터
export const extractLostIdeas = events => events.map(cardOf).filter(Boolean).reverse()

// /ask 응답의 deletedItems를 카드로 바꾼다. 회의 기록에서 찾을 수 없는 것은 뺀다.
export function matchDeletedCards(deletedItems, events) {
  const bySeq = new Map(events.map(event => [event.seq, event]))
  return deletedItems.flatMap(({ seq, reason }) => {
    const card = cardOf(bySeq.get(seq))
    return card ? [{ ...card, reason: reason ?? '' }] : []
  })
}

// 이번에 회의에 있는 동안 현재 보드로 가져온 삭제 순번. 목록과 질문 답변의 카드가 함께 본다.
export const useLostIdeas = meetingId => defineStore('peek:lost:' + meetingId, () => {
  const peek = usePeek(meetingId)
  const restored = ref(new Set())
  const markRestored = seq => restored.value.add(seq)
  const isRestored = seq => restored.value.has(seq)
  watch(() => peek.visit, () => { restored.value = new Set() }, { flush: 'sync' })
  return { restored, markRestored, isRestored }
})()
