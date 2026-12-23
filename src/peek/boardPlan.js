// 보드에 정리. 점선 초안을 버튼, 마우스, 말로 함께 고치고 승인하면 실제 요소로 만든다(ai docs/board-plan.md).
//
// - 초안은 이 브라우저에만 있다. 승인하기 전에는 서버의 보드나 다른 참여자에게 보내지 않는다.
// - 직접 조작(옮기기, 고치기, 빼기, 취소, 넣기, 되돌리기)은 서버를 기다리지 않고 바로 적용한다.
// - AI는 "어디쯤"만 정한다. 실제 좌표는 layoutDrafts가 지금 보드를 보고 계산한다.
import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { ApiError } from '../http.js'
import { contentBox } from '../canvas/camera.js'
import { FILLS, TABLE_CELL_MIN, defaultsFor } from '../canvas/schema.js'
import { sumTracks } from '../canvas/tableLayout.js'
import { planBoard } from './api.js'
import { QUESTION_MAX, askError } from './ask.js'
import { usePeek } from './store.js'

// 서버가 받는 초안 본문과 제목의 최대 길이
export const DRAFT_TEXT_MAX = 2000
const TITLE_MAX = 80

// --- 크기 ---

const WRITING = {
  memo: { width: 260, fontSize: 16, padding: 30, minHeight: 84 },
  text: { width: 320, fontSize: 20, padding: 8, minHeight: 40 },
}
const LINE_HEIGHT = 1.45

// 글자 폭 어림값. 한글은 글씨 크기와 거의 같고 영문과 숫자는 절반쯤이다.
const textWidth = (text, fontSize) =>
  [...text].reduce((sum, letter) => sum + (letter >= '\u1100' ? 0.95 : letter === ' ' ? 0.3 : 0.62), 0) * fontSize
const lineCount = (text, width, fontSize) =>
  text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(textWidth(line, fontSize) / width)), 0)

const CELL = { fontSize: 13, padding: 14, maxWidth: 260, twoLines: 44 }

export function sizeDraft(draft) {
  if (draft.type === 'table') {
    const longest = c => Math.max(...draft.cells.map(row => Math.max(...row[c].split('\n').map(line => textWidth(line, CELL.fontSize)))))
    const columnWidths = draft.cells[0].map((_, c) =>
      Math.round(Math.min(CELL.maxWidth, Math.max(TABLE_CELL_MIN.width, longest(c) + CELL.padding))))
    // 표 칸은 두 줄까지만 보인다(canvas.css).
    const rowHeights = draft.cells.map(row =>
      (row.some((cell, c) => lineCount(cell, columnWidths[c] - CELL.padding + 1, CELL.fontSize) > 1) ? CELL.twoLines : TABLE_CELL_MIN.height))
    return { ...draft, columnWidths, rowHeights, width: sumTracks(columnWidths), height: sumTracks(rowHeights) }
  }
  const { width, fontSize, padding, minHeight } = WRITING[draft.type]
  const height = Math.ceil(lineCount(draft.text, width - padding, fontSize) * fontSize * LINE_HEIGHT + padding)
  return { ...draft, width, height: Math.max(minHeight, height) }
}

// 초안을 캔버스 요소의 속성으로. 점선 미리보기와 실제로 넣는 요소가 같은 모습이 되게 함께 쓴다.
export function draftElement({ type, x, y, width, height, text, fill, cells, columnWidths, rowHeights }) {
  const box = { ...defaultsFor(type), type, x, y, width, height }
  if (type === 'table') return { ...box, cells, columnWidths, rowHeights }
  const writing = { ...box, text, textAlign: 'left', fontSize: WRITING[type].fontSize }
  return type === 'memo' ? { ...writing, fill } : writing
}

// 두 초안의 마주 보는 변 가운데를 잇는다. x, y는 보드 좌표, link는 상자에 대한 비율(links.js)이다.
export function draftArrow(from, to) {
  const gapX = Math.max(to.x - from.x - from.width, from.x - to.x - to.width)
  const gapY = Math.max(to.y - from.y - from.height, from.y - to.y - to.height)
  const forward = gapX >= gapY
    ? to.x + to.width / 2 >= from.x + from.width / 2
    : to.y + to.height / 2 >= from.y + from.height / 2
  const side = end => (gapX >= gapY ? { x: end, y: 0.5 } : { x: 0.5, y: end })
  const at = (box, link) => ({ x: box.x + box.width * link.x, y: box.y + box.height * link.y, link })
  return { from: at(from, side(forward ? 1 : 0)), to: at(to, side(forward ? 0 : 1)) }
}

// --- 배치 ---

export const DRAFT_GAP = 40
export const SHIFT_STEP = 160
const MARGIN = 16
const SIDES = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }

export const overlaps = (a, b, margin = 0) =>
  a.x < b.x + b.width + margin && b.x < a.x + a.width + margin && a.y < b.y + b.height + margin && b.y < a.y + a.height + margin

// 겹치는 것이 없을 때까지 한 방향으로만 비켜 간다. 한 번 지난 것과는 다시 겹치지 않으므로 반드시 끝난다.
function clearOf(box, [dx, dy], obstacles) {
  const at = { ...box }
  for (let i = 0; i < obstacles.length; i++) {
    const hit = obstacles.find(o => overlaps(at, o, MARGIN))
    if (!hit) break
    if (dx) at.x = dx > 0 ? hit.x + hit.width + DRAFT_GAP : hit.x - at.width - DRAFT_GAP
    else at.y = dy > 0 ? hit.y + hit.height + DRAFT_GAP : hit.y - at.height - DRAFT_GAP
  }
  return at
}

// (0, 0)에서 시작해 나란히 놓는다.
function arrange(cards, layout) {
  const columns = layout === 'vertical' ? 1 : layout === 'grid' ? Math.ceil(Math.sqrt(cards.length)) : cards.length
  const widths = []
  const heights = []
  cards.forEach((card, i) => {
    const c = i % columns
    const r = Math.floor(i / columns)
    widths[c] = Math.max(widths[c] ?? 0, card.width)
    heights[r] = Math.max(heights[r] ?? 0, card.height)
  })
  const start = (sizes, index) => sizes.slice(0, index).reduce((sum, size) => sum + size + DRAFT_GAP, 0)
  return cards.map((card, i) => ({ ...card, x: start(widths, i % columns), y: start(heights, Math.floor(i / columns)) }))
}

function beside(target, block, side) {
  const [dx, dy] = SIDES[side]
  return {
    ...block,
    x: dx > 0 ? target.x + target.width + DRAFT_GAP : dx < 0 ? target.x - block.width - DRAFT_GAP : target.x,
    y: dy > 0 ? target.y + target.height + DRAFT_GAP : dy < 0 ? target.y - block.height - DRAFT_GAP : target.y,
  }
}

// 새로 자리를 잡을 묶음(block)의 위치
function placeBlock(block, { layout, placement, elements, kept, current, center }) {
  const obstacles = [...elements, ...kept]
  const target = placement.mode === 'relative_to_element'
    && elements.find(el => String(el.id) === String(placement.targetElementId))
  if (target) {
    const side = SIDES[placement.side] ? placement.side : 'right'
    return clearOf(beside(target, block, side), SIDES[side], obstacles)
  }
  if (kept.length) {
    const side = layout === 'vertical' ? 'bottom' : 'right'
    return clearOf(beside(contentBox(kept), block, side), SIDES[side], obstacles)
  }
  // 떠 있던 초안을 다시 놓는 것이면 있던 자리에서 시작한다.
  if (current.length) {
    const { x, y } = contentBox(current)
    return clearOf({ ...block, x, y }, SIDES.right, obstacles)
  }
  const middle = { ...block, x: center.x - block.width / 2, y: center.y - block.height / 2 }
  if (!elements.some(el => overlaps(middle, el, MARGIN))) return middle
  return beside(contentBox(elements), block, 'right')
}

// 받은 초안(incoming)의 실제 위치와 크기를 정한다.
// current: 지금 떠 있는 초안(사용자가 옮긴 자리), elements: 보드의 요소들, center: 화면 가운데의 보드 좌표
export function layoutDrafts({ incoming, current = [], layout = 'horizontal', placement, elements = [], center = { x: 0, y: 0 } }) {
  const place = { mode: 'empty', side: 'right', dx: 0, dy: 0, ...placement }
  const before = new Map(current.map(draft => [draft.draftId, draft]))
  const cards = incoming.map(({ keepPosition, ...draft }) => {
    const old = before.get(draft.draftId)
    const stays = old && (keepPosition || place.mode === 'keep' || place.mode === 'shift')
    return { ...sizeDraft(draft), ...(stays ? { x: old.x, y: old.y } : { x: null, y: null }) }
  })
  const kept = cards.filter(card => card.x !== null)

  if (place.mode === 'shift' && kept.length) {
    const box = contentBox(kept)
    const dir = place.dx ? [Math.sign(place.dx), 0] : [0, Math.sign(place.dy) || 1]
    const to = clearOf({ ...box, x: box.x + place.dx * SHIFT_STEP, y: box.y + place.dy * SHIFT_STEP }, dir, elements)
    for (const card of kept) {
      card.x = Math.round(card.x + to.x - box.x)
      card.y = Math.round(card.y + to.y - box.y)
    }
  }

  const rest = cards.filter(card => card.x === null)
  if (rest.length) {
    const block = arrange(rest, layout)
    const at = placeBlock(contentBox(block), { layout, placement: place, elements, kept, current, center })
    rest.forEach((card, i) => {
      card.x = Math.round(at.x + block[i].x)
      card.y = Math.round(at.y + block[i].y)
    })
  }
  return cards
}

// --- 상태 ---

// 화면이 그릴 수 없는 초안은 빼고, 모르는 색은 기본색으로 바꾼다.
function readDrafts(list) {
  return (list ?? []).flatMap(({ draftId, type, title, text, fill, cells, keepPosition }) => {
    if (type === 'table' ? !cells?.[0]?.length : !WRITING[type] || !text) return []
    return [{
      draftId, type, title: title ?? '', text: text ?? '', cells: type === 'table' ? cells : null, keepPosition: Boolean(keepPosition),
      fill: fill !== 'none' && FILLS.includes(fill) ? fill : type === 'memo' ? 'yellow' : 'white',
    }]
  })
}

function boardPlanError(error) {
  if (error?.code === 'AI_TIMEOUT') return '초안을 준비하는 데 너무 오래 걸려 멈췄어요. 다시 시도해 주세요.'
  if (error?.status === 403) return '이 회의를 정리할 권한이 없어요.'
  if (error?.status === 401 || error?.code === 'NETWORK_ERROR') return askError(error)
  return '보드와 초안은 그대로 있어요. 잠시 후 다시 시도해 주세요.'
}

export const useBoardPlan = meetingId => defineStore('peek:board-plan:' + meetingId, () => {
  const auth = useAuthStore()
  const peek = usePeek(meetingId)
  const drafts = ref([])
  const arrows = ref([]) // [{ fromDraftId, toDraftId }]
  // [{ id, userText, reply, sources, status: loading | done | error | stopped }] userText가 비면 메뉴에서 시작한 것이다
  const thread = ref([])
  const error = ref('')
  const feedback = ref('') // 넣기와 되돌리기 결과. 위쪽 띠에 보인다
  const lastCommittedIds = ref([])
  const board = shallowRef(null) // CanvasView의 peekBoard
  const loading = computed(() => thread.value.some(item => item.status === 'loading'))
  // Ctrl+Z 등으로 이미 모두 없어졌으면 되돌릴 것이 없다.
  const hasRecentCommit = computed(() => lastCommittedIds.value.length > 0
    && (board.value?.hasAny?.(lastCommittedIds.value) ?? true))
  let controller = new AbortController()
  let nextId = 1

  const attach = value => { board.value = value }
  const detach = value => { if (board.value === value) board.value = null }
  const find = draftId => drafts.value.find(draft => draft.draftId === draftId)

  // 초안을 끝낼 때, 옛 초안으로 만든 답이 뒤늦게 와서 다시 띄우지 않게 요청을 끊는다.
  function stopRequest() {
    if (!loading.value) return
    controller.abort()
    controller = new AbortController()
    for (const item of thread.value) if (item.status === 'loading') item.status = 'stopped'
  }

  function clearDrafts() {
    stopRequest()
    drafts.value = []
    arrows.value = []
    feedback.value = ''
  }

  // --- 직접 조작 ---

  function moveDraft(draftId, x, y) {
    const draft = find(draftId)
    if (draft) Object.assign(draft, { x, y })
  }

  function editDraftText(draftId, value) {
    const draft = find(draftId)
    const text = value.trim().slice(0, DRAFT_TEXT_MAX)
    if (!draft || draft.type === 'table' || !text || text === draft.text) return
    const { height } = sizeDraft({ ...draft, text })
    Object.assign(draft, { text, title: text.split('\n')[0].slice(0, TITLE_MAX), height })
  }

  function dropDraft(draftId) {
    const left = drafts.value.filter(draft => draft.draftId !== draftId)
    if (!left.length) return clearDrafts()
    drafts.value = left
    arrows.value = arrows.value.filter(arrow => arrow.fromDraftId !== draftId && arrow.toDraftId !== draftId)
  }

  const cancel = clearDrafts

  function commit() {
    if (!drafts.value.length) return false
    const count = drafts.value.length
    const ids = board.value?.commitDrafts(drafts.value, arrows.value)
    if (!ids?.length) {
      feedback.value = '보드에 연결된 뒤 다시 넣어 주세요. 초안은 그대로 있어요.'
      return false
    }
    clearDrafts()
    lastCommittedIds.value = ids
    feedback.value = `${count}개를 보드에 넣었어요.`
    return true
  }

  // 다른 참여자가 고친 요소는 남긴다. 지금 되돌릴 수 없으면(연결 끊김, 저장 중) 기록을 그대로 둔다.
  function undoLastCommit() {
    if (!lastCommittedIds.value.length) return false
    const result = board.value?.undoCommitted(lastCommittedIds.value)
    if (!result) {
      feedback.value = '지금은 되돌릴 수 없어요. 잠시 후 다시 시도해 주세요.'
      return false
    }
    lastCommittedIds.value = []
    feedback.value = result.kept ? `다른 참여자가 고친 요소 ${result.kept}개는 남겨 두었어요.`
      : result.removed ? '방금 넣은 요소를 되돌렸어요.' : '방금 넣은 요소가 이미 보드에 없어요.'
    return true
  }

  // --- 말로 하는 명령 ---

  // sent는 보낼 때의 초안이다. 답을 기다리는 동안 직접 빼거나 고친 것이 우선한다.
  function apply(answer, sent) {
    const before = new Map(sent.map(draft => [draft.draftId, draft]))
    const incoming = readDrafts(answer.drafts).flatMap(draft => {
      const old = before.get(draft.draftId)
      const now = find(draft.draftId)
      if (old && !now) return []
      return [old && draft.type !== 'table' && now.type !== 'table' && now.text !== old.text
        ? { ...draft, text: now.text, title: now.title } : draft]
    })
    if (!incoming.length) return false
    const { elements = [], center } = board.value?.getBoardSnapshot() ?? {}
    drafts.value = layoutDrafts({
      incoming, current: drafts.value, layout: answer.layout, placement: answer.placement, elements, center,
    })
    arrows.value = (answer.arrows ?? []).filter(arrow => find(arrow.fromDraftId) && find(arrow.toDraftId))
    return true
  }

  // 답대로 하지 못했으면 대화에 보일 말을 돌려준다.
  function act(answer, sent) {
    switch (answer.action) {
      case 'UPDATE_DRAFT':
        if (apply(answer, sent)) board.value?.focusDrafts(drafts.value)
        return ''
      case 'APPROVE':
        apply(answer, sent)
        return commit() ? '' : feedback.value || '보드에 넣을 초안이 없어요.'
      case 'CANCEL':
        cancel()
        return ''
      case 'UNDO_LAST_COMMIT':
        if (undoLastCommit()) return feedback.value
        return feedback.value || '되돌릴 요소가 없어요.'
      default: // CLARIFY
        return ''
    }
  }

  async function run(item) {
    const { signal } = controller
    const sent = drafts.value.map(({ draftId, type, title, text, fill, cells }) =>
      ({ draftId, type, title, text, fill, cells, keepPosition: true }))
    error.value = feedback.value = ''
    Object.assign(item, { status: 'loading', reply: '', sources: [] })
    try {
      const answer = await planBoard(auth.token, meetingId, {
        instruction: item.userText, currentDrafts: sent, currentArrows: arrows.value.map(arrow => ({ ...arrow })),
        hasRecentCommit: hasRecentCommit.value, signal,
      })
      if (signal.aborted) return
      if (!answer?.action) throw new ApiError(0, 'AI_UNAVAILABLE', '')
      Object.assign(item, { status: 'done', reply: answer.reply ?? '', sources: answer.sources ?? [] })
      item.reply = act(answer, sent) || item.reply
    } catch (failure) {
      if (signal.aborted) return
      if (failure?.status === 401) peek.expired = true
      item.status = 'error'
      error.value = boardPlanError(failure)
    }
  }

  // 빈 말이면 서버가 기본 정리 초안을 만든다. 답을 기다리는 동안에는 새 말을 받지 않는다.
  async function send(instruction = '') {
    if (loading.value) return
    thread.value.push({ id: nextId++, userText: instruction.trim().slice(0, QUESTION_MAX), reply: '', sources: [], status: 'loading' })
    await run(thread.value.at(-1))
  }

  async function retry() {
    const last = thread.value.at(-1)
    if (last?.status === 'error') await run(last)
  }

  watch(() => peek.visit, () => {
    clearDrafts()
    thread.value = []
    error.value = ''
    lastCommittedIds.value = []
  }, { flush: 'sync' })

  return {
    drafts, arrows, thread, loading, error, feedback, lastCommittedIds, hasRecentCommit,
    attach, detach, moveDraft, editDraftText, dropDraft, cancel, commit, undoLastCommit, send, retry,
  }
})()
