// 처음부터 조회한 회의 한 개의 기록을 기준으로 복기한다.
export function replay(events, until) {
  const elements = new Map()
  for (let i = 0; i < until; i++) {
    const event = events[i]
    if (!event || event.sequenceNo !== i + 1 || event.meetingId !== events[0].meetingId) {
      throw new Error('회의 기록을 다시 불러와 주세요.')
    }
    const { type, elementId, payload } = event
    switch (type) {
      case 'CHAT': break
      case 'ELEMENT_CREATED':
        elements.set(elementId, { ...payload, id: elementId })
        break
      case 'ELEMENT_MOVED':
        if (!elements.has(elementId)) throw new Error('이동할 메모가 없습니다.')
        elements.set(elementId, { ...elements.get(elementId), ...payload })
        break
      case 'ELEMENT_DELETED':
        elements.delete(elementId)
        break
      default: throw new Error('지원하지 않는 이벤트입니다.')
    }
  }
  return [...elements.values()]
}
