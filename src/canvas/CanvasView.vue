<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useCanvasStore, useMeetingCanvas, useWorkspaceCanvas } from './store.js'
import { arrowFromPoints, limitPoints, pathData, strokeFromPoints } from './ops.js'
import { useLiveCanvas } from './live.js'
import { useAuthStore } from '../auth/store.js'
import { defaultsFor } from './schema.js'
import { arrowHead, diamondPoints, isWriting, textStyle } from './render.js'
import { TOOL_BY_KEY, canLock, toolAfterCreate } from './tools.js'
import { COLOR_NAMES, STYLE_OPTIONS, TEXT_SIZES, commonValue, styleChanges } from './style.js'
import { UNDO_LIMIT, createUndoHistory, stepFor } from './undo.js'
import { COLORS } from './schema.js'
import { enterFullscreen, exitFullscreen, fullscreen, syncFullscreen } from './fullscreen.js'
import { handlesFor, resizeChanges } from './geometry.js'
import { layerChanges, stacked, topZ } from './layers.js'
import { SNAP_PX, anchorsNear, canSnapTo, nearestAnchor } from './snap.js'
import { LINKS, detachChanges, followLinks, moveChanges } from './links.js'
import { boxFrom, hitBox, toggle } from './selection.js'
import { ZOOM, ZOOM_STEP, centerAt, centerOn, contentBox, edgeMarker, fitView, panBy, pinch, toScreen, toWorld, wheelFactor, zoomAt, zoomTo } from './camera.js'
import CanvasToolbar from './CanvasToolbar.vue'
import CanvasElement from './CanvasElement.vue'
import CanvasTableEditor from './CanvasTableEditor.vue'
import { elementFromApi } from './events.js'
import { sumTracks, tableChanges } from './tableLayout.js'
import ProofreadControl from '../ai/ProofreadControl.vue'
import ReplayTimeline from '../replay/ReplayTimeline.vue'
import PeekDock from '../peek/PeekDock.vue'
import BoardDrafts from '../peek/BoardDrafts.vue'
import { draftArrow, draftElement, useBoardPlan } from '../peek/boardPlan.js'
import { usePeek } from '../peek/store.js'
import { elementNumber, useAsk, whyQuestion } from '../peek/ask.js'
import { timeReader } from '../replay/time.js'
import { describer, historyOf, restoredElement, useMeetingReplay } from '../replay/meetingReplay.js'
import './canvas.css'
import '../replay/replay.css'

// 기본 크기. 메모는 프로토타입 카드 비율을 따릅니다.
const SIZE = {
  memo: { width: 176, height: 156 },
  text: { width: 240, height: 40 },
  shape: { width: 140, height: 90 },
}

const props = defineProps({
  workspaceId: { type: Number, default: null },
  userId: { type: Number, default: null },
  // 회의 캔버스면 서버와 실시간으로 맞춘다(live.js). 없으면 이 브라우저 안에서만 편집한다.
  meetingId: { type: Number, default: null },
  // 회의 멤버. 복기 타임라인과 변경 이력에 이름을 붙인다.
  members: { type: Array, default: () => [] },
  // 휴대폰 채팅 탭과 피크 탭 위의 작은 보드. 보드 전체가 들어오게 맞춰 보여 주기만 한다(조작은 덮은 버튼이 막는다).
  mini: Boolean,
})
const auth = useAuthStore()
const live = props.meetingId == null ? null : useLiveCanvas({
  meetingId: props.meetingId,
  workspaceId: props.workspaceId,
  store: useMeetingCanvas(props.meetingId),
  token: auth.token,
  me: props.userId ?? auth.user?.userId,
})
const store = live ? null
  : props.workspaceId == null ? useCanvasStore() : useWorkspaceCanvas(props.userId, props.workspaceId)
// 저장된 요소들. 회의면 확정된 보드에 확정 전 내 편집을 겹친 모습이다.
const saved = computed(() => (live ? live.view.value : { elements: store.elements, list: store.list }))
// 메모와 텍스트는 글이 길거나 글씨가 크면 저장된 높이보다 크게 그려진다. { id: 화면에 그려진 높이 }
const drawnHeights = ref({})
const asDrawn = el => (isWriting(el) ? { ...el, height: Math.max(el.height, drawnHeights.value[el.id] ?? 0) } : el)
// 붙은 화살표를 도형의 지금 위치에 맞춘 목록(links.js). 도형의 저장된 높이는 바꾸지 않는다.
function follow(items) {
  const arrows = new Map(followLinks(items.map(asDrawn)).filter(el => el.type === 'arrow').map(el => [el.id, el]))
  return items.map(el => arrows.get(el.id) ?? el)
}
// 화면이 읽는 요소들
const list = computed(() => follow(saved.value.list))
const els = computed(() => Object.fromEntries(list.value.map(el => [el.id, el])))
// 요소를 바꾸는 유일한 길. 회의면 서버로 보내고, 아니면 바로 스토어에 넣는다.
const commit = (op, opId) => {
  if (!live) return store.apply(op)
  if (op.kind === 'delete' && lookup(op.id)?.type === 'arrow') op = { ...op, deletesArrow: true }
  live.commit(op, opId)
}
// 새로 만든 요소가 서버 ID를 받으면 임시 ID를 서버 ID로 바꿔 읽는다.
const rid = id => (live && id != null ? live.resolveId(id) : id)

// --- 되돌리기 (undo.js) ---
// 사용자가 한 조작은 edit로 보내 기록한다. 한 번의 동작(여러 개 옮기기 등)에서 나온 조작은 한 묶음이다.
const undoHistory = createUndoHistory(UNDO_LIMIT, rid)
// 되돌리기는 화면에 맞춘 화살표가 아니라 저장된 값으로 비교한다.
const lookup = id => saved.value.elements[rid(id)]
let pendingSteps = null
function record(op) {
  const step = stepFor(op, op.kind === 'create' ? null : lookup(op.id))
  if (!step) return
  if (!pendingSteps) {
    pendingSteps = []
    queueMicrotask(() => {
      undoHistory.push(pendingSteps)
      pendingSteps = null
    })
  }
  pendingSteps.push(step)
}
function edit(op, opId) {
  record(op)
  commit(op, opId)
}
// 로컬 보드에서만 연결을 끊는다. 회의에서는 서버가 삭제와 함께 처리한다.
function detach(ids) {
  for (const c of detachChanges(list.value, ids)) commit({ kind: 'update', ...c })
}
const arrowsFirst = (a, b) => Number(lookup(b)?.type === 'arrow') - Number(lookup(a)?.type === 'arrow')
// 새 요소는 늘 맨 앞에 만든다.
const onTop = element => ({ ...element, z: topZ(list.value) })
const create = element => edit({ kind: 'create', element: onTop(element) })
// 과거 요소를 되살린다. seq는 가져온 시점의 회의 순번이다(back docs/canvas.md "복원 출처 기록").
const createFrom = (element, elementId, seq) =>
  edit({ kind: 'create', element: onTop(element), restoredFrom: { elementId, seq } })
const undoNotice = ref('')
let undoNoticeTimer
function showUndoNotice(text) {
  undoNotice.value = text
  clearTimeout(undoNoticeTimer)
  undoNoticeTimer = setTimeout(() => (undoNotice.value = ''), 3200)
}
function undoRedo(direction) {
  if (live && !live.canUndoRedo()) return
  const taken = undoHistory.take(direction, lookup, newId)
  if (!taken) return
  // 본문과 삭제는 서버가 버전을 확인한다. 아직 저장 중인 요소가 있으면 잠시 뒤에 다시 하게 한다.
  const versioned = taken.ops.filter(op => op.kind === 'delete' || (op.kind === 'update' && op.baseVersion != null))
  if (live && !versioned.every(op => live.canEditVersioned(op.id))) return undoHistory.giveBack(direction, taken.entry)
  const deletes = taken.ops.filter(op => op.kind === 'delete')
  if (!live) detach(deletes.map(op => rid(op.id)))
  // 화살표도 함께 지울 때 연결된 도형이 먼저 지워지면 화살표 버전이 바뀐다.
  deletes.sort((a, b) => arrowsFirst(a.id, b.id))
  const opposite = []
  for (const op of [...deletes, ...taken.ops.filter(op => op.kind !== 'delete')]) {
    const step = stepFor(op, op.kind === 'create' ? null : lookup(op.id))
    commit(op)
    if (step) opposite.push(step)
  }
  undoHistory.settle(direction, opposite)
  menu.value = null
  sel.value = sel.value.filter(id => lookup(id))
  if (taken.skipped.includes('changed')) showUndoNotice('다른 참여자가 그 뒤에 바꾼 요소는 되돌리지 않았어요.')
  else if (taken.skipped.length) showUndoNotice('이미 지워진 요소는 되돌리지 않았어요.')
}
// 회의면 보드 아래에 복기 타임라인이 늘 있다(prototype-site와 같다). 과거 시점이면 같은 캔버스가 읽기 전용 보드가 된다.
const replay = props.meetingId == null ? null : useMeetingReplay(props.meetingId)
const past = computed(() => Boolean(replay?.active))
const peek = props.meetingId == null ? null : usePeek(props.meetingId)
const boardPlan = props.meetingId == null ? null : useBoardPlan(props.meetingId)
const nameOf = who => props.members.find(m => m.userId === who)?.nickname ?? '참여자'
const words = computed(() => describer(replay?.events ?? [], nameOf))
const timeOf = computed(() => timeReader(replay?.events ?? []))
const stamp = computed(() => (replay?.current ? timeOf.value(replay.current.at).text : '시작'))
const focusId = computed(() => (replay?.current?.el != null ? String(replay.current.el) : null))
// 캔버스 영역. 보드는 경계 없이 이 안에서 옮기고 확대한다(camera.js).
const viewport = ref(null)
const cam = ref({ x: 0, y: 0, z: 1 })
// 사용자가 화면을 만지기 전까지만, 요소가 처음 보이면 그곳을 가운데로 맞춘다.
let touched = false
let framed = false
function frame() {
  if (touched || framed || !viewport.value) return
  const box = contentBox(shown.value)
  const r = viewport.value.getBoundingClientRect()
  cam.value = centerOn(box, r.width, r.height)
  if (box) framed = true
}
// 캔버스 영역 크기. 화면 밖 참여자 표시(F-025)에 쓴다.
const size = ref({ width: 0, height: 0 })
const memoPreview = ref('')
const previewMemo = computed(() => {
  if (!memoPreview.value || past.value) return null
  const bounds = contentBox(list.value.map(asDrawn))
  const center = toWorld(cam.value, size.value.width * .65, size.value.height / 2)
  return {
    ...defaultsFor('memo'), type: 'memo', text: memoPreview.value, textAlign: 'left', fontSize: 16,
    x: Math.round(bounds ? bounds.x + bounds.width + 32 : center.x - 165),
    y: Math.round(bounds?.y ?? center.y - 100), width: 330, height: 200,
  }
})

provide('peekMemo', {
  preview(text) {
    if (past.value || !live || !text.trim() || text.length > 10_000) return false
    memoPreview.value = text
    const item = previewMemo.value
    goTo({ x: item.x + item.width / 2, y: item.y + item.height / 2 })
    return true
  },
  clear() { memoPreview.value = '' },
  approve() {
    if (!previewMemo.value || live?.status.value !== 'live') return false
    create({ ...previewMemo.value, id: newId() })
    memoPreview.value = ''
    return true
  },
})
// 피크의 버린 아이디어: 지운 요소를 현재 보드에 새 요소로 만든다. 붙었던 도형과의 연결은 되살리지 않는다(restore와 같다).
provide('peekRestore', {
  canRestore: computed(() => live?.status.value === 'live'),
  restoreDeleted({ el: elementId, payload, seq }) {
    if (live?.status.value !== 'live' || !payload?.before) return false
    const el = elementFromApi({ elementId, type: payload.before.type, data: payload.before.data })
    if (el.type === 'arrow') el.startLink = el.endLink = null
    const copy = restoredElement(el, { newId, exists: Boolean(els.value[el.id]) })
    if (past.value) replay.goLive()
    createFrom(copy, elementId, seq)
    pickTool('select')
    sel.value = [copy.id]
    goTo({ x: copy.x + (copy.width ?? 0) / 2, y: copy.y + (copy.height ?? 0) / 2 })
    return true
  },
})

// 피크의 보드에 정리: 점선 초안(peek/boardPlan.js)을 실제 요소로 넣고 되돌린다. 기존 요소는 고치거나 지우지 않는다.
const editedByOthers = id => replay.events.some(e => e.type === 'ELEMENT_UPDATE' && String(e.el) === id
  && e.who !== (props.userId ?? auth.user?.userId))
const peekBoard = {
  canCommit: computed(() => live?.status.value === 'live'),
  getBoardSnapshot: () => ({
    elements: list.value.map(asDrawn),
    center: toWorld(cam.value, size.value.width / 2, size.value.height / 2),
  }),
  hasAny: ids => ids.some(id => lookup(id)),
  // 만든 요소들의 ID를 돌려준다. 한 번에 만들어 Ctrl+Z 한 번으로 모두 되돌아간다.
  commitDrafts(drafts, arrows) {
    if (!peekBoard.canCommit.value || !drafts.length) return null
    if (past.value) replay.goLive()
    const boxes = new Map(drafts.map(draft => [draft.draftId, { ...draftElement(draft), id: newId() }]))
    for (const element of boxes.values()) create(element)
    const lines = arrows.map(({ fromDraftId, toDraftId }) => {
      const from = boxes.get(fromDraftId)
      const to = boxes.get(toDraftId)
      const ends = draftArrow(from, to)
      return {
        ...arrowFromPoints(newId(), [ends.from.x, ends.from.y], [ends.to.x, ends.to.y]),
        startLink: { elementId: from.id, ...ends.from.link }, endLink: { elementId: to.id, ...ends.to.link },
      }
    })
    lines.forEach(create)
    const ids = [...boxes.values()].map(element => element.id)
    pickTool('select')
    peekBoard.focusDrafts(drafts)
    sel.value = ids
    return ids.concat(lines.map(line => line.id))
  },
  // 방금 넣은 요소들을 지운다. 다른 참여자가 고친 요소는 남긴다(서버도 undoCreate로 다시 확인한다).
  // 지금 보낼 수 없으면 null
  undoCommitted(ids) {
    if (!peekBoard.canCommit.value || !live.canUndoRedo()) return null
    const present = ids.map(rid).filter(id => lookup(id))
    const mine = present.filter(id => !editedByOthers(id))
    if (!mine.every(id => live.canEditVersioned(id))) return null
    sel.value = sel.value.filter(id => !mine.includes(rid(id)))
    for (const id of mine.sort(arrowsFirst)) edit({ kind: 'delete', id, baseVersion: lookup(id).version, undoCreate: true })
    return { removed: mine.length, kept: present.length - mine.length }
  },
  // 초안이 도구 막대, 타임라인, 열린 피크 패널에 가리지 않게 화면을 옮긴다. 다 들어오지 않을 때만 축소하고,
  // 좁은 화면이라 읽을 수 없게 작아지면 첫 초안을 보여 준다. 고른 요소는 내려놓아 Esc가 바로 초안을 취소하게 한다.
  focusDrafts(drafts) {
    if (!drafts.length) return
    if (past.value && !peek.tour) replay.goLive()
    sel.value = []
    const panel = peek.open && size.value.width >= 900 ? 380 : 0
    const fit = (items, zoom) => fitView(contentBox(items), size.value.width, size.value.height,
      { top: EDGE.top + 80, right: EDGE.right + 24, bottom: EDGE.bottom + 24, left: EDGE.left + 24 + panel }, zoom)
    const all = fit(drafts, cam.value.z)
    const readable = Math.min(cam.value.z, 0.6)
    glideTo(all.z >= readable ? all : centerAt({ ...cam.value, z: readable }, drafts[0].x + drafts[0].width / 2,
      drafts[0].y + drafts[0].height / 2, size.value.width, size.value.height))
  },
}
provide('peekBoard', peekBoard)

let sizeObserver = null
// 테두리 표시를 두지 않는 여백: 위는 도구 막대, 회의면 아래는 복기 타임라인과 파란 친구 자리
const EDGE = { top: 92, right: 12, bottom: props.meetingId == null ? 12 : 104, left: 12 }
// F-025 화면 밖 참여자 방향 표시: 내 화면 밖에 커서가 있는 참여자를 그 방향 테두리에 이름과 화살표로 보여 준다.
const offscreen = computed(() => {
  if (past.value || !live) return []
  const { width, height } = size.value
  return live.cursors.value.flatMap(c => {
    const at = edgeMarker(toScreen(cam.value, c.x, c.y), width, height, EDGE)
    if (!at) return []
    // 표시가 캔버스 밖으로 잘리지 않게, 왼쪽 테두리면 왼쪽 끝을, 오른쪽이면 오른쪽 끝을 그 점에 맞춘다.
    const shift = `${(-100 * at.x) / width}% ${(-100 * at.y) / height}%`
    // x, y는 참여자의 보드 좌표 그대로 두고(누르면 그곳으로 간다), 표시 위치는 left, top에 둔다.
    return [{ ...c, left: at.x, top: at.y, deg: (at.angle * 180) / Math.PI, shift }]
  })
})
// 누르면 그 참여자 위치가 화면 가운데에 오도록 부드럽게 옮긴다. 배율은 그대로다.
const gliding = ref(false)
let glideTimer = null
function goTo(c) {
  touched = true
  gliding.value = true
  clearTimeout(glideTimer)
  glideTimer = setTimeout(() => (gliding.value = false), 400)
  cam.value = centerAt(cam.value, c.x, c.y, size.value.width, size.value.height)
}
// 오른쪽 아래 줌 바: 축소, 배율(누르면 100%), 확대, 화면 맞춤. 버튼으로 바꿀 때는 부드럽게 옮긴다.
function glideTo(next) {
  touched = true
  gliding.value = true
  clearTimeout(glideTimer)
  glideTimer = setTimeout(() => (gliding.value = false), 400)
  cam.value = next
}
const zoomLabel = computed(() => Math.round(cam.value.z * 100) + '%')
const zoomBy = factor => glideTo(zoomTo(cam.value, cam.value.z * factor, size.value.width, size.value.height))
const resetZoom = () => glideTo(zoomTo(cam.value, 1, size.value.width, size.value.height))
// 화면 맞춤은 지금 보이는 보드(실시간이면 현재, 복기면 그 시점)의 요소를 도구 막대·타임라인에 가리지 않게 맞춘다.
function fitAll() {
  const pad = 24
  glideTo(fitView(contentBox(shown.value), size.value.width, size.value.height,
    { top: EDGE.top + pad, right: EDGE.right + pad, bottom: (tucked.value ? 40 : EDGE.bottom) + pad, left: EDGE.left + pad }))
}
// 전체화면: 회의 화면이면 캔버스와 회의 채팅을 담은 상자를, 그 밖에는 캔버스만 화면에 꽉 채운다(fullscreen.js).
const page = ref(null)
const ownRoot = ref(false)
const fullscreenRoot = () => page.value?.closest('[data-fullscreen-root]') ?? page.value
function toggleFullscreen() {
  if (fullscreen.value) return exitFullscreen()
  const root = fullscreenRoot()
  ownRoot.value = root === page.value
  if (root) void enterFullscreen(root)
}
const onFullscreenChange = () => syncFullscreen()
// 복기 바 숨기기. 처음에는 떠 있다.
const tucked = ref(false)
// 작은 보드는 보는 위치(cam)를 건드리지 않고 따로 맞춘다. 보드 탭으로 돌아가면 보던 자리 그대로다.
// 큰 보드도 전체가 들어오도록 손으로 줄일 수 있는 한계(25%)보다 더 줄인다.
// 피크가 넣기 전에 보여 주는 초안이나 메모가 있으면 그것만 크게 맞춘다.
const MINI_ZOOM = 0.04
const peekPreview = computed(() => {
  if (past.value || !peek?.open) return null
  if (previewMemo.value) return [previewMemo.value]
  return boardPlan?.drafts.length ? boardPlan.drafts : null
})
const view = computed(() => (props.mini
  ? fitView(contentBox(peekPreview.value ?? shown.value), size.value.width, size.value.height,
    { top: peekPreview.value && !previewMemo.value ? 66 : 12, right: 12, bottom: past.value ? 52 : 12, left: 12 }, 1, MINI_ZOOM)
  : cam.value))
const boardStyle = computed(() => ({
  transform: `translate(${view.value.x}px, ${view.value.y}px) scale(${view.value.z})`,
  '--z': view.value.z,
}))
// 점 무늬도 보드와 같이 움직이고 커진다.
const dotsStyle = computed(() => ({
  backgroundPosition: `${view.value.x}px ${view.value.y}px`,
  // 작은 보드에서는 점이 뭉개지지 않게 간격을 그대로 둔다.
  backgroundSize: props.mini ? '21px 21px' : `${21 * view.value.z}px ${21 * view.value.z}px`,
}))
// 파란 친구 자세 (프로토타입 pose()): 실시간이면 졸고, 과거면 회중시계, 넘기는 동안은 그쪽을 본다.
const playing = ref(false)
const glance = ref(null)
let glanceTimer = null
watch(() => replay?.pos, (now, before) => {
  if (!past.value || now === before || before == null) return
  clearTimeout(glanceTimer)
  glance.value = now > before ? 'right' : 'left'
  glanceTimer = setTimeout(() => (glance.value = null), 380)
})
const pose = computed(() => {
  if (!past.value) return 'sleep'
  if (playing.value) return 'right'
  return glance.value ?? 'watch'
})
const menu = ref(null) // 우클릭 메뉴 { x, y, ids, kind: 'past' | 'live' | 'history' }
const tool = ref('select')
// 고른 요소들(여러 개 선택). 크기 손잡이는 하나만 골랐을 때만 나온다.
const sel = ref([])
const selectedId = computed(() => (sel.value.length === 1 ? sel.value[0] : null))
// 도구를 고르면 고정은 풀린다. 다른 도구를 드는 동안에는 고른 것이 보이지 않으므로 선택도 내려놓는다.
const toolLocked = ref(false)
function pickTool(id) {
  tool.value = id
  toolLocked.value = false
  if (id !== 'select') sel.value = []
}
function lockTool(id = tool.value) {
  if (!canLock(id)) return
  const on = !(tool.value === id && toolLocked.value)
  pickTool(id)
  toolLocked.value = on
}
// 도형과 화살표는 만든 뒤 바로 옮기거나 고칠 수 있게 선택 도구로 돌아가 그것을 고른다.
function afterCreate(id = null) {
  const next = toolAfterCreate(tool.value, toolLocked.value)
  if (next === tool.value) return
  pickTool(next)
  sel.value = id ? [id] : []
}
const isSelected = id => sel.value.some(x => rid(x) === id)
const board = ref(null)
const editor = ref(null)

// 조작 중에만 쓰는 로컬 표시 상태. 스토어에는 확정될 때 op 하나로만 들어간다.
const drag = ref(null) // { id, ids, startX, startY, dx, dy, moved } 고른 것 여럿 중 하나를 잡으면 같이 움직인다
const resize = ref(null) // { id, handle, startX, startY, changes }
const draft = ref(null) // 사각형/원/화살표 { type, x0, y0, x1, y1 } | 펜 { type: 'stroke', points } | { type: 'erasing' }
const editing = ref(null) // 편집을 시작할 때의 version과 originalText를 함께 보관한다.
const tableEdit = ref(null)
const tableTarget = computed(() => tableEdit.value?.id == null ? null : els.value[rid(tableEdit.value.id)])
const tableConflict = computed(() => tableEdit.value?.id != null
  && (!tableTarget.value || ['cells', 'columnWidths', 'rowHeights'].some(key =>
    JSON.stringify(tableTarget.value[key]) !== JSON.stringify(tableEdit.value[key]))))
const proofreadAnchor = computed(() => {
  if (!editing.value) return null
  const { x, y, width } = editing.value
  const { width: viewWidth, height: viewHeight } = size.value
  const edge = toScreen(cam.value, x + width, y)
  const left = Math.max(8, Math.min(edge.x + 8, viewWidth - 44))
  const top = Math.max(8, Math.min(edge.y, viewHeight - 44))
  const panelWidth = Math.max(0, Math.min(280, viewWidth - 16))
  const panelLeft = Math.max(8, Math.min(left, viewWidth - panelWidth - 8))
  const above = top > viewHeight / 2
  return {
    above,
    style: {
      left: left + 'px',
      top: top + 'px',
      '--proofread-panel-left': (panelLeft - left) + 'px',
      '--proofread-panel-width': panelWidth + 'px',
      '--proofread-panel-height': Math.max(0, (above ? top : viewHeight - top - 36) - 16) + 'px',
    },
  }
})

const draftBox = computed(() => {
  const d = draft.value
  if (!['rect', 'ellipse', 'diamond'].includes(d?.type)) return null
  return {
    x: Math.min(d.x0, d.x1),
    y: Math.min(d.y0, d.y1),
    width: Math.abs(d.x1 - d.x0),
    height: Math.abs(d.y1 - d.y0),
  }
})

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

// 화면에 그릴 모습. 옮기거나 크기를 바꾸는 중이면 아직 확정 안 된 값을 덮어 보여 준다.
function display(el) {
  const d = drag.value
  if (d?.moved && d.ids.some(x => rid(x) === el.id)) return { ...el, ...moveChanges(el, d.ids.map(rid), d.dx, d.dy) }
  const r = resize.value
  if (r?.changes && rid(r.id) === el.id) return { ...el, ...r.changes }
  return el
}

// 과거 보드의 요소들. 붙은 화살표도 그 시점의 도형 위치에 맞춘다.
const pastList = computed(() => (past.value ? follow(replay.board.list) : []))
const shown = computed(() => stacked(past.value ? pastList.value : follow(list.value.map(display))))

// --- 색과 글씨 크기 ---
// 고른 요소에 배경이나 글자가 있으면 도구 막대 아래에 색 막대를 띄운다. 여러 개를 고르면 한 번에 바꾼다.
const picked = computed(() => sel.value.map(id => els.value[rid(id)]).filter(Boolean))
const selectedTable = computed(() => (!past.value && tool.value === 'select' && picked.value.length === 1
  && picked.value[0].type === 'table' ? picked.value[0] : null))
const styleBar = computed(() => {
  if (past.value || tool.value !== 'select' || editing.value || !picked.value.length) return null
  const fill = commonValue(picked.value, 'fill')
  const textColor = commonValue(picked.value, 'textColor')
  const fontSize = commonValue(picked.value, 'fontSize')
  return fill === undefined && textColor === undefined ? null : { fill, textColor, fontSize }
})
function setStyle(prop, value) {
  for (const c of styleChanges(picked.value, prop, value)) edit({ kind: 'update', id: c.id, changes: c.changes })
}

// 맨 앞으로(front), 맨 뒤로(back)
function moveLayer(edge) {
  const ids = sel.value.map(rid)
  menu.value = null
  for (const c of layerChanges(list.value, ids, edge)) edit({ kind: 'update', ...c })
}

// 그려진 높이를 읽는다. 글, 글씨 크기, 폭이 바뀌면(크기를 바꾸는 중에도) 다시 잰다.
const placed = computed(() => (past.value ? replay.board.list : list.value.map(display)))
function measureWriting() {
  const next = {}
  for (const el of placed.value.filter(isWriting)) {
    const node = board.value?.querySelector(`[data-id="${CSS.escape(el.id)}"]`)
    next[el.id] = node?.offsetHeight || drawnHeights.value[el.id] || 0 // 편집 중이라 숨었으면 전에 잰 값
  }
  drawnHeights.value = next
}
watch(() => placed.value.filter(isWriting).map(el => [el.id, el.width, el.height, el.fontSize, el.text].join('|')).join('\n'),
  measureWriting, { flush: 'post' })

// 선택 도구로 고른 요소에만 크기 조절 손잡이를 보여 준다.
const handles = computed(() => {
  const el = els.value[rid(selectedId.value)]
  if (past.value || tool.value !== 'select' || editing.value || !el) return []
  return handlesFor(asDrawn(display(el)))
})

// 글자 요소의 모양. 속성표의 값(색 이름, 글씨 크기, 정렬)을 CSS로 옮긴다.
// 메모, 텍스트에 속성을 더하면 여기에도 한 줄 더한다.
function toBoard(e) {
  const r = viewport.value.getBoundingClientRect()
  return toWorld(cam.value, e.clientX - r.left, e.clientY - r.top)
}

// --- 화살표 자석 (snap.js) ---
// 화살표 끝 가까이에 있는 도형의 붙을 점들과, 지금 붙은 점. { anchors, on }
const snap = ref(null)
// 붙을 점이 가까우면 그 점(link 포함)을, 아니면 그대로 돌려준다. Alt를 누르면 붙지 않는다.
// other는 화살표의 반대쪽 끝이다. 두 끝이 한 점에 붙어 화살표가 사라지지 않게 그 점은 뺀다.
function snapped(p, e, other = null) {
  snap.value = null
  if (e.altKey) return p
  const z = cam.value.z
  const shapes = list.value.filter(canSnapTo).map(asDrawn)
  const anchors = anchorsNear(shapes, p, (SNAP_PX * 2) / z)
    .filter(a => !other || Math.hypot(a.x - other.x, a.y - other.y) > 1)
  if (!anchors.length) return p
  const on = nearestAnchor(anchors, p, SNAP_PX / z)
  snap.value = { anchors, on }
  return on ?? p
}
watch([tool, past], () => (snap.value = null))

function hitId(target) {
  return target?.closest?.('[data-id]')?.dataset.id ?? null
}

// --- 메모와 텍스트 편집 ---

async function startEdit(target) {
  editing.value = target
  await nextTick()
  editor.value?.focus()
}

function editExisting(el) {
  if (live && !live.canEditVersioned(el.id)) return
  startEdit({ ...el, originalText: el.text })
}

function editTable(el, point, cell = null) {
  if (el && live && !live.canEditVersioned(el.id)) return
  tableEdit.value = el
    ? { ...el, cell }
    : { id: null, ...defaultsFor('table'), x: Math.round(point.x), y: Math.round(point.y), cell }
}

function saveTable(layout) {
  const draft = tableEdit.value
  if (!draft || past.value || tableConflict.value) return
  const target = tableTarget.value
  if (target && live && !live.canEditVersioned(target.id)) return
  if (!target) {
    const id = newId()
    create({ id, type: 'table', x: draft.x, y: draft.y,
      width: sumTracks(layout.columnWidths), height: sumTracks(layout.rowHeights), ...layout })
    afterCreate(id)
  } else {
    const changes = tableChanges(draft, target, layout)
    if (Object.keys(changes).length) edit({ kind: 'update', id: target.id, changes, baseVersion: target.version })
  }
  tableEdit.value = null
}

function editNew(type, p) {
  startEdit({ ...defaultsFor(type), id: null, type, x: Math.round(p.x), y: Math.round(p.y), ...SIZE[type] })
}

function commitEdit() {
  const ed = editing.value
  if (!ed) return
  editing.value = null
  if (ed.id === null) {
    if (!ed.text.trim()) return
    const { type, x, y, width, height, text } = ed
    create({ id: newId(), type, x, y, width, height, text })
  } else if (ed.originalText !== ed.text && (live || els.value[rid(ed.id)])) {
    edit({ kind: 'update', id: rid(ed.id), changes: { text: ed.text }, baseVersion: ed.version })
  }
}

function onEditorFocusOut(event) {
  if (!event.relatedTarget?.closest?.('.editor, .canvas-proofread')) commitEdit()
}

function keepEditorFocus(event) {
  if (event.target.closest('button')) event.preventDefault()
}

function onEditorKeydown(e) {
  if (e.isComposing) return // 한글 조합 중 엔터는 글자 확정용
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    commitEdit()
  } else if (e.key === 'Escape') {
    editing.value = null
  }
}

// --- 포인터 ---

// 빈 곳을 끌면 화면을 옮긴다(프로토타입 단축키 도움말 "빈 곳 드래그, 휠: 화면 이동"). 끝이 없다.
const pan = ref(null)
let stopPan = null
function startPan(e) {
  pan.value = { x: e.clientX, y: e.clientY, cam: cam.value }
  const move = m => {
    cam.value = panBy(pan.value.cam, m.clientX - pan.value.x, m.clientY - pan.value.y)
  }
  const up = stopPan = () => {
    pan.value = stopPan = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

// 범위 선택: Shift + 빈 곳 드래그. 상자에 닿은 요소를 모두 고른다(이미 고른 것은 그대로). 과거 보드에서도 된다.
const marquee = ref(null)
function startMarquee(e) {
  const p0 = toBoard(e)
  const base = past.value ? [...replay.selectedIds] : sel.value.map(rid)
  marquee.value = boxFrom(p0.x, p0.y, p0.x, p0.y)
  const move = m => {
    const p = toBoard(m)
    marquee.value = boxFrom(p0.x, p0.y, p.x, p.y)
    if (past.value) replay.select(hitBox(pastList.value, marquee.value, base))
    else sel.value = hitBox(list.value, marquee.value, base)
  }
  const up = () => {
    marquee.value = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

// 두 손가락: 확대와 이동. 모든 도구와 과거 보드에서 된다.
// 한 손가락 조작은 누르는 순간 시작하므로, 두 번째 손가락이 닿으면 하던 것을 저장하지 않고 취소한다.
// 누르자마자 만들거나 지우는 도구는 되돌릴 수 없으므로, 손가락을 떼거나 끌기 시작할 때까지 기다린다(held).
const HOLD_TOOLS = ['memo', 'text', 'table', 'eraser']
const HOLD_SLOP = 8
const touches = new Map() // pointerId -> 화면 좌표
const pinching = ref(false)
let pinchFrom = null // { cam, points }
let held = null
let selectedBefore = []

function touchPoints() {
  const r = viewport.value.getBoundingClientRect()
  return [...touches.values()].slice(0, 2).map(p => ({ x: p.x - r.left, y: p.y - r.top }))
}

// 캔버스보다 먼저(capture) 받아서, 두 번째 손가락부터는 도구로 보내지 않는다.
function onTouchDown(e) {
  if (e.pointerType !== 'touch' || e.target.closest('.el-pop, .canvas-proofread')) return
  if (!touches.size) {
    selectedBefore = past.value ? [...replay.selectedIds] : [...sel.value]
    window.addEventListener('pointermove', onTouchMove)
    window.addEventListener('pointerup', onTouchUp)
    window.addEventListener('pointercancel', onTouchUp)
  }
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (touches.size < 2) return
  e.stopPropagation()
  e.preventDefault()
  if (!pinching.value) cancelAction()
  startPinch()
}

function startPinch() {
  touched = true
  gliding.value = false
  pinching.value = true
  pinchFrom = { cam: cam.value, points: touchPoints() }
}

function onTouchMove(e) {
  if (!touches.has(e.pointerId)) return
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pinching.value) cam.value = pinch(pinchFrom.cam, pinchFrom.points, touchPoints())
  else if (held && Math.hypot(e.clientX - held.clientX, e.clientY - held.clientY) > HOLD_SLOP) releaseHeld()
}

function onTouchUp(e) {
  if (!touches.delete(e.pointerId)) return
  if (!touches.size) stopTouches()
  if (held) {
    // 끌지 않고 뗐다: 그 자리를 누른 것으로 친다. 브라우저가 취소했으면 버린다.
    if (e.type === 'pointerup') {
      releaseHeld()
      onPointerUp()
    }
    held = null
  }
  if (!pinching.value) return
  if (touches.size > 1) return startPinch()
  pinching.value = false
  // 한 손가락이 남으면 이어서 화면을 옮긴다.
  const [rest] = touches.values()
  if (rest) startPan({ clientX: rest.x, clientY: rest.y })
}

function releaseHeld() {
  const e = held
  held = null
  press(e)
}

function stopTouches() {
  window.removeEventListener('pointermove', onTouchMove)
  window.removeEventListener('pointerup', onTouchUp)
  window.removeEventListener('pointercancel', onTouchUp)
}

// 한 손가락으로 하던 것을 저장하지 않고 그만둔다. 고른 것도 누르기 전으로 돌린다.
function cancelAction() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  stopPan?.()
  if (draft.value?.type === 'stroke') live?.cancelStroke()
  held = snap.value = resize.value = drag.value = draft.value = menu.value = null
  if (past.value) replay.select(selectedBefore)
  else if (tool.value === 'select') sel.value = selectedBefore
}

const adding = e => e.ctrlKey || e.metaKey || e.shiftKey

// 휠: 화면 이동. Ctrl(맥은 Cmd) + 휠, 트랙패드 핀치: 마우스 위치를 기준으로 확대·축소.
function onWheel(e) {
  if (e.target.closest?.('.el-pop, .canvas-proofread')) return // 변경 이력과 교정 결과는 그 안에서 스크롤한다
  e.preventDefault()
  touched = true
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.value.clientHeight : 1
  if (e.ctrlKey || e.metaKey) {
    const r = viewport.value.getBoundingClientRect()
    cam.value = zoomAt(cam.value, e.clientX - r.left, e.clientY - r.top, wheelFactor(e.deltaY * unit))
    return
  }
  // Shift + 휠은 가로로 옮긴다(마우스 휠처럼 deltaX가 없을 때).
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
  const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
  cam.value = panBy(cam.value, -dx * unit, -dy * unit)
}

function onPointerDown(e) {
  if (e.button !== 0 || e.target.closest('textarea, button')) return
  e.preventDefault()
  touched = true
  menu.value = null
  // 과거 보드: 요소를 고르기만 한다(가져오기 버튼과 우클릭 메뉴용). 빈 곳은 화면 이동, Shift면 범위 선택.
  if (past.value) {
    const id = hitId(e.target)
    if (id && adding(e)) return replay.select(toggle(replay.selectedIds, id))
    if (id) return replay.select([id])
    if (e.shiftKey) return startMarquee(e)
    replay.select([])
    return startPan(e)
  }
  if (e.pointerType === 'touch' && HOLD_TOOLS.includes(tool.value)) held = e
  else press(e)
}

// 지금 도구로 누른 자리에서 시작한다.
function press(e) {
  commitEdit()

  const p = toBoard(e)
  const id = hitId(e.target)
  const el = id && els.value[id]

  switch (tool.value) {
    case 'select': {
      const handle = e.target.closest('[data-handle]')?.dataset.handle
      if (handle && els.value[rid(selectedId.value)]) {
        resize.value = { id: rid(selectedId.value), handle, startX: e.clientX, startY: e.clientY, height: asDrawn(els.value[rid(selectedId.value)]).height, changes: null }
        break
      }
      if (el && adding(e)) {
        sel.value = toggle(sel.value.map(rid), id)
        return
      }
      if (!el) {
        if (e.shiftKey) return startMarquee(e)
        sel.value = []
        return startPan(e)
      }
      // 여럿 고른 것 중 하나를 잡으면 같이 옮기고, 아니면 그것만 고른다.
      const group = isSelected(id) && sel.value.length > 1 ? sel.value.map(rid) : [id]
      if (group.length === 1) sel.value = [id]
      drag.value = { id, ids: group, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false }
      break
    }
    case 'memo':
    case 'text':
      if (el && isWriting(el)) editExisting(el)
      else editNew(tool.value, p)
      afterCreate()
      return
    case 'table':
      editTable(el?.type === 'table' ? el : null, p)
      return
    case 'rect':
    case 'ellipse':
    case 'diamond':
      draft.value = { type: tool.value, x0: p.x, y0: p.y, x1: p.x, y1: p.y }
      break
    case 'arrow': {
      const from = snapped(p, e)
      draft.value = { type: 'arrow', x0: from.x, y0: from.y, x1: from.x, y1: from.y, startLink: from.link, endLink: null }
      break
    }
    case 'pen': {
      const point = [Math.round(p.x), Math.round(p.y)]
      draft.value = { type: 'stroke', points: [point] }
      live?.startStroke()
      live?.strokePoint(point)
      break
    }
    case 'eraser':
      erase(id)
      draft.value = { type: 'erasing' }
      break
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

// 보드 위에서 움직이면 다른 참여자에게 내 커서를 보여 준다. 실제 전송은 live.js가 모아서 한다.
function onBoardPointerMove(e) {
  if (live) live.moveCursor(toBoard(e))
  // 화살표를 그리기 전에도 어디에 붙을지 보여 준다.
  if (tool.value === 'arrow' && !past.value && !draft.value && !pinching.value) snapped(toBoard(e), e)
}

function onPointerMove(e) {
  const r = resize.value
  if (r) {
    const el = els.value[rid(r.id)]
    if (!el) return
    let dx = (e.clientX - r.startX) / cam.value.z
    let dy = (e.clientY - r.startY) / cam.value.z
    let links = {}
    if (el.type === 'arrow') {
      const ends = handlesFor(el)
      const end = ends.find(h => h.name === r.handle)
      const at = snapped({ x: end.x + dx, y: end.y + dy }, e, ends.find(h => h !== end))
      dx = at.x - end.x
      dy = at.y - end.y
      const key = LINKS[r.handle === 'start' ? 0 : 1]
      if (at.link || el[key]) links = { [key]: at.link ?? null }
    }
    // 높이는 끌기 시작할 때 그려진 값으로 고정한다. 끄는 동안 글 줄이 바뀌어도 기준이 흔들리지 않는다.
    r.changes = { ...resizeChanges({ ...el, height: r.height }, r.handle, dx, dy), ...links }
    return
  }
  const d = drag.value
  if (d) {
    d.dx = (e.clientX - d.startX) / cam.value.z
    d.dy = (e.clientY - d.startY) / cam.value.z
    if (Math.abs(d.dx) + Math.abs(d.dy) > 2) d.moved = true
    return
  }
  const f = draft.value
  if (!f) return
  if (f.type === 'erasing') return erase(hitId(document.elementFromPoint(e.clientX, e.clientY)))
  const p = toBoard(e)
  if (f.type === 'stroke') {
    const point = [Math.round(p.x), Math.round(p.y)]
    f.points.push(point)
    live?.strokePoint(point)
  }
  else {
    const to = f.type === 'arrow' ? snapped(p, e, { x: f.x0, y: f.y0 }) : p
    Object.assign(f, { x1: to.x, y1: to.y })
    if (f.type === 'arrow') f.endLink = to.link
  }
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)

  snap.value = null
  const r = resize.value
  resize.value = null
  if (r?.changes && els.value[rid(r.id)]) edit({ kind: 'update', id: rid(r.id), changes: r.changes })

  const d = drag.value
  drag.value = null
  // 여럿 고른 채 하나를 누르기만 했으면 그것만 고른다(프로토타입과 같다).
  if (d && !d.moved && d.ids.length > 1) sel.value = [d.id]
  if (d?.moved) {
    // 저장하면 붙은 화살표의 위치가 바뀌므로 옮길 값을 먼저 모두 정한다.
    const ids = d.ids.map(rid)
    const moves = ids.filter(id => els.value[id]).map(id => ({ id, changes: moveChanges(els.value[id], ids, d.dx, d.dy) }))
    for (const { id, changes } of moves) {
      edit({ kind: 'update', id, changes: { ...changes, x: Math.round(changes.x), y: Math.round(changes.y) } })
    }
  }

  const f = draft.value
  const box = draftBox.value
  draft.value = null
  if (f?.type === 'stroke') {
    const element = onTop(strokeFromPoints(newId(), limitPoints(f.points)))
    record({ kind: 'create', element })
    if (live) live.endStroke(element)
    else commit({ kind: 'create', element })
  } else if (f?.type === 'arrow') {
    // 거의 끌지 않은 화살표는 만들지 않는다. 방향을 알 수 없어서다.
    if (Math.hypot(f.x1 - f.x0, f.y1 - f.y0) < 8) return
    // 변의 가운데는 정수가 아닐 수 있어 소수 첫째 자리까지 남긴다.
    const round = v => Math.round(v * 10) / 10
    const arrow = arrowFromPoints(newId(), [round(f.x0), round(f.y0)], [round(f.x1), round(f.y1)])
    create({ ...arrow, startLink: f.startLink ?? null, endLink: f.endLink ?? null })
    afterCreate(arrow.id)
  } else if (box) {
    // 거의 끌지 않았으면 클릭한 자리에 기본 크기로 만든다.
    const small = box.width < 5 && box.height < 5
    const shape = small ? { x: box.x, y: box.y, ...SIZE.shape } : box
    const id = newId()
    create({ id, type: f.type, ...roundBox(shape) })
    afterCreate(id)
  }
}

function roundBox({ x, y, width, height }) {
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

// ids는 함께 지우는 요소들이다. 같이 지울 화살표는 연결을 끊을 필요가 없다.
function erase(id, ids = [id]) {
  id = rid(id)
  const el = els.value[id]
  if (!el || (live && !live.canEditVersioned(id))) return
  sel.value = sel.value.filter(x => rid(x) !== id)
  if (!live) detach([id].concat(ids.filter(x => x !== id)))
  edit({ kind: 'delete', id, baseVersion: el.version })
}

const eraseAll = ids => (live ? [...ids].sort(arrowsFirst) : ids).forEach(id => erase(id, ids))

function onDoubleClick(e) {
  if (past.value || tool.value !== 'select') return
  const el = els.value[hitId(e.target)]
  if (el && isWriting(el)) editExisting(el)
  else if (el?.type === 'table') {
    const cell = e.target.closest('[data-row][data-column]')?.dataset
    editTable(el, null, cell ? [Number(cell.row), Number(cell.column)] : null)
  }
}

// --- 단축키 ---

function onKeydown(e) {
  // 피크 패널이 열려 있으면 Esc는 패널부터 닫는다.
  if (e.key === 'Escape' && peek?.open) return peek.close()
  if (e.key === 'Escape' && menu.value) {
    menu.value = null
    return
  }
  if (e.target.closest?.('textarea, input, .canvas-proofread')) return
  // 고른 것이나 그리던 것이 없으면 Esc로 점선 초안을 취소한다.
  if (e.key === 'Escape' && boardPlan?.drafts.length && !past.value && !tableEdit.value
    && tool.value === 'select' && !sel.value.length && !draft.value) return boardPlan.cancel()
  // 전체화면은 Esc로 끝낸다. 브라우저 전체화면이면 브라우저가 먼저 끝내고, 창 안 전체화면이면 여기서 끝낸다.
  if (e.key === 'Escape' && fullscreen.value) {
    void exitFullscreen()
    return
  }
  // Ctrl + 0: 100%, Ctrl + +/-: 확대·축소. 브라우저 확대 대신 캔버스를 확대한다. 실시간과 복기 모두.
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const zoomKey = { '0': 'reset', Numpad0: 'reset', '+': 'in', '=': 'in', NumpadAdd: 'in', '-': 'out', _: 'out', NumpadSubtract: 'out' }
    const what = zoomKey[e.key] ?? zoomKey[e.code]
    if (what) {
      e.preventDefault()
      if (what === 'reset') resetZoom()
      else zoomBy(what === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP)
      return
    }
  }
  // Ctrl+Z: 되돌리기, Ctrl+Shift+Z·Ctrl+Y: 다시 실행. 내 조작만, 실시간 보드에서만.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase())) {
    e.preventDefault()
    if (past.value || editing.value) return
    return undoRedo(e.key.toLowerCase() === 'y' || e.shiftKey ? 'redo' : 'undo')
  }
  // Ctrl+A: 보드의 요소를 모두 고른다. 과거 보드에서도 된다.
  if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && !e.altKey) {
    e.preventDefault()
    if (past.value) return replay.select(pastList.value.map(el => el.id))
    commitEdit()
    pickTool('select')
    sel.value = list.value.map(el => el.id)
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  // F: 전체화면 켜고 끄기. 실시간과 복기 모두.
  if (e.key.toLowerCase() === 'f' && !e.shiftKey) {
    e.preventDefault()
    return toggleFullscreen()
  }
  // 과거 보드는 읽기 전용이라 Esc(선택 해제)만 받는다.
  if (past.value) {
    if (e.key === 'Escape') replay.select([])
    return
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel.value.length) {
    e.preventDefault()
    return eraseAll(sel.value.map(rid))
  }
  // Esc: 그리던 도형은 버리고 선택 도구로 돌아간다. 펜 획은 이미 실시간으로 보였으므로 그대로 남긴다.
  if (e.key === 'Escape') {
    if (draft.value && draft.value.type !== 'stroke') draft.value = null
    pickTool('select')
    sel.value = []
    return
  }
  // ]: 맨 앞으로, [: 맨 뒤로
  if ((e.key === ']' || e.key === '[') && sel.value.length) {
    e.preventDefault()
    return moveLayer(e.key === ']' ? 'front' : 'back')
  }
  // Q: 지금 도구를 고정하거나 푼다
  if (e.key.toLowerCase() === 'q') return lockTool()
  const next = TOOL_BY_KEY[e.key.toLowerCase()]
  if (next) pickTool(next)
}

// 과거 시점으로 가면 쓰던 메모는 저장하고, 끌던 것과 선택은 내려놓는다.
watch(past, on => {
  menu.value = null
  if (!on) return
  tableEdit.value = null
  commitEdit()
  onPointerUp()
  sel.value = []
})

// 과거 보드에서 고른 요소를 현재 보드에 새 요소로 만들고 현재로 돌아온다(F-018, 프로토타입 restoreEls).
// 새 생성 이벤트로 기록되고 과거 기록은 그대로다. 같은 요소가 아직 보드에 있으면 조금 비켜 놓는다.
function restore() {
  // 붙은 화살표는 그 시점에 보이던 자리로 가져온다. 지금 보드의 도형에는 다시 붙이지 않는다.
  const picked = pastList.value.filter(el => replay.selectedIds.includes(el.id))
    .map(el => (el.type === 'arrow' ? { ...el, startLink: null, endLink: null } : el))
  if (!picked.length) return
  const sources = stacked(picked)
  const copies = sources.map(el => restoredElement(el, { newId, exists: Boolean(els.value[el.id]) }))
  const seq = replay.pos
  menu.value = null
  replay.goLive()
  copies.forEach((copy, i) => createFrom(copy, sources[i].id, seq))
  pickTool('select')
  sel.value = copies.map(el => el.id)
}

// 우클릭 메뉴(프로토타입과 같다): 과거 보드는 "현재로 가져오기", 실시간 보드는 "변경 이력 보기", "맨 앞으로", "맨 뒤로", "삭제".
function onContextMenu(e) {
  if (pinching.value) return e.preventDefault()
  const id = hitId(e.target)
  if (!id || !replay) return
  e.preventDefault()
  const p = toBoard(e)
  // 고른 것 밖을 누르면 그것만 고른다. 고른 것 안이면 고른 것 모두에 적용한다.
  if (past.value) {
    if (!replay.selectedIds.includes(id)) replay.select([id])
    if (!replay.selected.length) return
    menu.value = { x: p.x, y: p.y, ids: [...replay.selectedIds], kind: 'past' }
  } else {
    if (!els.value[id]) return
    commitEdit()
    pickTool('select')
    if (!isSelected(id)) sel.value = [id]
    menu.value = { x: p.x, y: p.y, ids: sel.value.map(rid), kind: 'live' }
  }
}

// 변경 이력: 이 요소를 바꾼 이벤트를 시간순으로. 누르면 그때 보드와 채팅으로 간다.
const history = computed(() => (menu.value?.kind === 'history' ? historyOf(replay.events, menu.value.ids[0]) : []))
// 여러 개면 메뉴 글자 앞에 "3개 "
const menuCount = computed(() => (menu.value?.ids.length > 1 ? `${menu.value.ids.length}개 ` : ''))
function showHistory() {
  menu.value = { ...menu.value, kind: 'history' }
}
function seekHistory(seq) {
  menu.value = null
  replay.open(seq)
}
// 이 요소가 바뀐 이유를 피크에게 묻는다. 서버 번호를 받기 전(저장 중)에는 물을 수 없다.
const whyId = () => elementNumber(rid(menu.value.ids[0]))
function askWhy() {
  const id = whyId()
  const el = els.value[String(id)]
  menu.value = null
  if (id === null || !el) return
  void useAsk(props.meetingId).why(id, whyQuestion(el))
  peek.show('ask')
}
function deleteFromMenu() {
  const { ids } = menu.value
  menu.value = null
  eraseAll(ids)
}

// 과거 요소를 하나 고르면 오른쪽 위에 작은 "현재로 가져오기" 버튼 (여럿이면 우클릭 메뉴로)
const restoreSpot = computed(() => {
  const el = past.value && replay.selected.length === 1 ? pastList.value.find(x => x.id === replay.selected[0].id) : null
  return el ? { left: el.x + (el.width ?? 0) + 'px', top: el.y + 'px' } : null
})

watch(() => shown.value.length, frame)
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  measureWriting()
  frame()
  // 처음 크기는 바로 잰다. ResizeObserver는 화면이 그려질 때에야 알려 준다.
  if (viewport.value) {
    const r = viewport.value.getBoundingClientRect()
    size.value = { width: r.width, height: r.height }
  }
  if (viewport.value && typeof ResizeObserver !== 'undefined') {
    sizeObserver = new ResizeObserver(([entry]) => {
      size.value = { width: entry.contentRect.width, height: entry.contentRect.height }
    })
    sizeObserver.observe(viewport.value)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  clearTimeout(undoNoticeTimer)
  void exitFullscreen()
  sizeObserver?.disconnect()
  clearTimeout(glideTimer)
  clearTimeout(glanceTimer)
  stopTouches()
  onPointerUp()
})

// 용도별 묶음. 도구 단축키는 도구 버튼에 올리면 보인다.
const KEYS_HELP = [
  { title: '선택', keys: [
    ['클릭', '선택'],
    ['Ctrl / Shift + 클릭', '여러 개 선택'],
    ['Shift + 드래그', '범위 선택'],
    ['Ctrl + A', '전체 선택'],
    ['Esc', '선택 해제, 선택 도구로'],
  ] },
  { title: '그리기', keys: [
    ['Q', '도구 고정해 이어 그리기'],
    ['Alt + 화살표 끌기', '도형에 안 붙이기'],
  ] },
  { title: '편집', keys: [
    ['드래그', '옮기기'],
    ['모서리 드래그', '크기 바꾸기'],
    ['더블클릭', '내용 수정'],
    ['Shift + Enter', '메모 줄바꿈'],
    ['Delete', '삭제'],
    ['우클릭', '이력, 순서, 삭제'],
    ['] / [', '맨 앞으로 / 맨 뒤로'],
  ] },
  { title: '화면', keys: [
    ['빈 곳 드래그, 휠', '이동'],
    ['Ctrl + 휠, ＋, −', '확대, 축소'],
    ['Ctrl + 0', '100%로'],
    ['F / Esc', '전체화면 켜기 / 끄기'],
  ] },
  { title: '되돌리기', keys: [
    ['Ctrl + Z', '되돌리기'],
    ['Ctrl + Shift + Z', '다시 실행'],
  ] },
]
// '+', '/', ','는 키가 아니라 이음 기호로 그린다.
const keyParts = k => k.split(/\s*([+/,])\s*/).map(w => ({ w, sep: /^[+,/]$/.test(w) }))
</script>

<template>
  <div ref="page" class="canvas-page" :class="{ replay: replay, 'is-fullscreen': fullscreen, 'fullscreen-own': fullscreen && ownRoot }">
    <div class="canvas dots" :class="{ gliding, 'timeline-tucked': tucked }" :style="dotsStyle">
      <div class="keys">
        <button type="button" aria-label="단축키 도움말" aria-describedby="keys-list">?</button>
        <div id="keys-list" class="keys-list" role="tooltip">
          <section v-for="group in KEYS_HELP" :key="group.title">
            <b>{{ group.title }}</b>
            <dl>
              <template v-for="[k, v] in group.keys" :key="k">
                <dt><template v-for="(p, i) in keyParts(k)" :key="i"><i v-if="p.sep">{{ p.w }}</i><kbd v-else>{{ p.w }}</kbd></template></dt>
                <dd>{{ v }}</dd>
              </template>
            </dl>
          </section>
        </div>
      </div>
      <!-- 과거 시점이면 도구 막대 자리에 "12월 21일 (월) 14:23 / 읽기 전용"과 "현재로 돌아가기" (프로토타입 paint()) -->
      <div v-if="past" class="tools history-bar" role="status">
        <b>{{ stamp }}<small>읽기 전용</small></b>
        <button type="button" class="primary" @click="replay.goLive()">현재로 돌아가기</button>
      </div>
      <CanvasToolbar v-else :tool="tool" :locked="toolLocked" @pick="pickTool" @lock="lockTool" />
      <div v-if="styleBar" class="style-bar" role="toolbar" aria-label="색과 글씨 크기" @pointerdown.stop>
        <div v-if="styleBar.fill !== undefined" class="swatches" role="group" aria-label="배경색">
          <span class="swatch-label" aria-hidden="true">배경</span>
          <button v-for="c in STYLE_OPTIONS.fill" :key="c" type="button" class="swatch" :class="'c-' + c"
            :style="{ '--c': COLORS[c] }" :aria-pressed="styleBar.fill === c" :aria-label="`배경 ${COLOR_NAMES[c]}`"
            :title="`배경 ${COLOR_NAMES[c]}`" @click="setStyle('fill', c)" />
        </div>
        <span v-if="styleBar.fill !== undefined && styleBar.textColor !== undefined" class="style-sep" aria-hidden="true" />
        <div v-if="styleBar.textColor !== undefined" class="swatches" role="group" aria-label="글자색">
          <span class="swatch-label" aria-hidden="true">글자</span>
          <button v-for="c in STYLE_OPTIONS.textColor" :key="c" type="button" class="swatch letter" :class="'c-' + c"
            :style="{ '--c': COLORS[c] }" :aria-pressed="styleBar.textColor === c" :aria-label="`글자 ${COLOR_NAMES[c]}`"
            :title="`글자 ${COLOR_NAMES[c]}`" @click="setStyle('textColor', c)"><span aria-hidden="true">가</span></button>
        </div>
        <span v-if="styleBar.fontSize !== undefined" class="style-sep" aria-hidden="true" />
        <div v-if="styleBar.fontSize !== undefined" class="swatches" role="group" aria-label="글씨 크기">
          <span class="swatch-label" aria-hidden="true">크기</span>
          <button v-for="(s, i) in TEXT_SIZES" :key="s.value" type="button" class="size" :style="{ fontSize: 11 + i * 3 + 'px' }"
            :aria-pressed="styleBar.fontSize === s.value" :aria-label="`글씨 ${s.name}`" :title="`글씨 ${s.name}`" @click="setStyle('fontSize', s.value)">가</button>
        </div>
      </div>
      <div v-else-if="selectedTable" class="style-bar">
        <button type="button" @click="editTable(selectedTable)">표 편집</button>
      </div>
      <!-- 오른쪽 위: 연결 상태와 전체화면. 화면 맞춤(줌 바의 네 모서리)과 헷갈리지 않게 대각선 화살표와 글자로 그린다. -->
      <div class="corner">
        <b v-if="!past && live && live.status.value !== 'live'" class="live-state" role="status">
          {{ live.status.value === 'connecting' ? '연결하는 중' : live.status.value === 'offline' ? '연결 끊김, 다시 연결하는 중' : '연결 종료' }}
        </b>
        <button type="button" class="screen-toggle" :aria-pressed="fullscreen"
          :aria-label="fullscreen ? '전체화면 끝내기' : '전체화면으로 보기'" :title="fullscreen ? '전체화면 끝내기 (Esc)' : '전체화면으로 보기 (F)'"
          @click="toggleFullscreen">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path v-if="fullscreen" d="M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5" />
            <path v-else d="M14 10l6-6M15 4h5v5M10 14l-6 6M9 20H4v-5" />
          </svg>
          <span>{{ fullscreen ? '끝내기' : '전체화면' }}</span>
        </button>
      </div>
      <p v-if="live?.notice.value" class="live-notice" role="alert">{{ live.notice.value }}</p>
      <p v-else-if="undoNotice" class="live-notice" role="status">{{ undoNotice }}</p>
      <details v-if="live?.unsavedText.value.size" class="unsaved-text">
        <summary>저장되지 않은 본문 {{ live.unsavedText.value.size }}개</summary>
        <div v-for="[opId, text] in live.unsavedText.value" :key="opId">
          <textarea aria-label="저장되지 않은 본문" :value="text" readonly />
          <button type="button" @click="live.unsavedText.value.delete(opId)">목록에서 지우기</button>
        </div>
      </details>

      <div
        ref="viewport"
        class="viewport"
        :class="[past ? 'locked' : `tool-${tool}`, { panning: pan }]"
        @pointerdown.capture="onTouchDown"
        @pointerdown="onPointerDown"
        @pointermove="onBoardPointerMove"
        @pointerleave="!draft && !resize && (snap = null)"
        @dblclick="onDoubleClick"
        @contextmenu="onContextMenu"
        @wheel="onWheel"
      >
        <div ref="board" class="board" :style="boardStyle">

          <div v-if="previewMemo" class="peek-memo-ghost" aria-hidden="true"
            :style="{ left: previewMemo.x + 'px', top: previewMemo.y + 'px', width: previewMemo.width + 'px',
              minHeight: previewMemo.height + 'px' }">{{ previewMemo.text }}</div>

          <!-- 모든 요소를 앞뒤 순서(layers.js)대로 그린다. 뒤에 그린 것이 위에 온다. -->
          <CanvasElement
            v-for="el in shown"
            v-show="past || rid(editing?.id) !== el.id"
            :key="(past ? 'past:' : '') + el.id"
            :el="el"
            :class="past
              ? { focus: focusId === el.id, selected: replay.selectedIds.includes(el.id) }
              : { selected: tool === 'select' && isSelected(el.id) }"
          />

          <BoardDrafts v-if="boardPlan?.drafts.length && !past" :meeting-id="meetingId" :zoom="cam.z" :pinching="pinching" />

          <!-- 고른 과거 요소의 작은 "현재로 가져오기" 버튼 (프로토타입 el-history) -->
          <button v-if="restoreSpot" type="button" class="el-restore" :style="restoreSpot"
            aria-label="현재로 가져오기" title="현재로 가져오기" @click="restore">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
          </button>

          <!-- 우클릭 메뉴와 변경 이력 (프로토타입 el-pop) -->
          <div v-if="menu" class="el-pop" role="menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @pointerdown.stop @contextmenu.prevent>
            <button v-if="menu.kind === 'past'" type="button" role="menuitem" @click="restore">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
              {{ menuCount }}현재로 가져오기
            </button>
            <template v-else-if="menu.kind === 'live'">
              <button v-if="menu.ids.length === 1" type="button" role="menuitem" @click="showHistory">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v5l3 2M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9z" /></svg>
                변경 이력 보기
              </button>
              <button v-if="menu.ids.length === 1" type="button" role="menuitem" :disabled="whyId() === null" @click="askWhy">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" /></svg>
                왜 이렇게 됐어?
              </button>
              <button type="button" role="menuitem" @click="moveLayer('front')">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14M12 20V9M7 14l5-5 5 5" /></svg>
                {{ menuCount }}맨 앞으로
              </button>
              <button type="button" role="menuitem" @click="moveLayer('back')">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20h14M12 4v11M7 10l5 5 5-5" /></svg>
                {{ menuCount }}맨 뒤로
              </button>
              <button type="button" role="menuitem" class="danger" @click="deleteFromMenu">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                {{ menuCount }}삭제
              </button>
            </template>
            <template v-else>
              <b>변경 이력</b>
              <button v-for="e in history" :key="e.seq" type="button" role="menuitem" @click="seekHistory(e.seq)">
                <time>{{ timeOf(e.at).text }}</time><span class="who">{{ nameOf(e.who) }}</span><span class="grow">{{ words.kind(e) }}</span>
              </button>
              <p v-if="!history.length">아직 기록이 없어요</p>
              <small>누르면 그때의 보드와 채팅으로 이동해요</small>
            </template>
          </div>

          <div v-if="marquee" class="marquee" :style="{ left: marquee.x + 'px', top: marquee.y + 'px', width: marquee.width + 'px', height: marquee.height + 'px' }" />

          <svg v-if="!past" class="draft" width="1" height="1">
            <rect v-if="draftBox && draft.type === 'rect'" v-bind="draftBox" rx="10" />
            <ellipse
              v-else-if="draftBox && draft.type === 'ellipse'"
              :cx="draftBox.x + draftBox.width / 2"
              :cy="draftBox.y + draftBox.height / 2"
              :rx="draftBox.width / 2"
              :ry="draftBox.height / 2"
            />
            <polygon v-else-if="draftBox && draft.type === 'diamond'" :points="diamondPoints(draftBox)" />
            <template v-else-if="draft?.type === 'arrow'">
              <path class="ink" :d="pathData([[draft.x0, draft.y0], [draft.x1, draft.y1]])" />
              <path class="ink" :d="arrowHead([[draft.x0, draft.y0], [draft.x1, draft.y1]])" />
            </template>
            <path v-else-if="draft?.type === 'stroke'" class="ink" :d="pathData(draft.points)" />
            <template v-if="snap">
              <circle v-for="(a, i) in snap.anchors" :key="i" class="anchor" :class="{ on: a === snap.on }" :cx="a.x" :cy="a.y" :r="(a === snap.on ? 6 : 3.5) / cam.z" />
            </template>
            <!-- 다른 참여자가 그리는 중인 펜. 저장되면 확정 획으로 바뀐다. -->
            <path v-for="s in live?.strokes.value" :key="s.key" class="ink remote" :style="{ stroke: s.color }" :d="pathData(s.points)" />
          </svg>

          <div
            v-for="c in (past ? [] : live?.cursors.value)"
            :key="c.who"
            class="remote-cursor"
            :style="{ left: c.x + 'px', top: c.y + 'px', '--who': c.color }"
            aria-hidden="true"
          >
            <svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 2l5 14 2-6 6-2z" /></svg>
            <span>{{ c.name }}</span>
          </div>

          <div
            v-for="h in handles"
            :key="h.name"
            :data-handle="h.name"
            :class="['handle', h.name, { outset: isWriting(els[rid(selectedId)]) }]"
            :style="{ left: h.x + 'px', top: h.y + 'px' }"
          />

          <textarea
            v-if="editing && !past"
            ref="editor"
            v-model="editing.text"
            :class="['el', 'editor', editing.type]"
            :placeholder="editing.type === 'memo' ? '내용 입력 후 Enter' : '텍스트 입력 후 Enter'"
            :style="{ left: editing.x + 'px', top: editing.y + 'px', width: editing.width + 'px', minHeight: editing.height + 'px', ...textStyle(editing) }"
            maxlength="10000"
            @keydown="onEditorKeydown"
            @focusout="onEditorFocusOut"
          />
        </div>
        <ProofreadControl v-if="editing && !past && auth.token" v-model="editing.text" class="canvas-proofread"
          :class="{ 'proofread-above': proofreadAnchor.above }" :style="proofreadAnchor.style"
          :token="auth.token" :max-length="10000" @focusout="onEditorFocusOut"
          @pointerdown.stop @mousedown="keepEditorFocus" @dblclick.stop />
      </div>
      <p v-if="!past && !list.length && !editing" class="empty">메모나 펜으로 회의를 시작해 보세요.</p>

      <!-- F-025 화면 밖 참여자: 그 방향 테두리에 이름과 화살표. 누르면 그 위치로 이동 -->
      <button v-for="c in offscreen" :key="'edge:' + c.who" type="button" class="edge-mate"
        :style="{ left: c.left + 'px', top: c.top + 'px', translate: c.shift, '--who': c.color }"
        :aria-label="`${c.name}님 위치로 이동`" :title="`${c.name}님 위치로 이동`" @click="goTo(c)">
        <svg class="edge-arrow" width="14" height="14" viewBox="0 0 24 24" :style="{ rotate: c.deg + 'deg' }" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
        <span>{{ c.name }}</span>
      </button>

      <!-- 복기 타임라인: 회의 보드 아래에 늘 있다. 끝이면 "N/N · 현재" -->
      <p v-if="replay?.error" class="replay-error timeline-error" role="alert">
        {{ replay.errorMessage }}
        <button v-if="![401, 403, 404].includes(replay.error.status)" type="button" @click="replay.load()">다시 불러오기</button>
      </p>
      <ReplayTimeline
        v-else-if="replay"
        v-model:tucked="tucked"
        collapsible
        :events="replay.events"
        :pos="replay.pos"
        :unit="replay.unit"
        :describe="e => (e ? words.kind(e) : '시작')"
        :live="!past"
        @playing="value => (playing = value)"
        @update:pos="replay.seek"
        @update:unit="value => (replay.unit = value)"
      />
      <PeekDock v-if="replay" :meeting-id="meetingId" :pose="pose" :board-height="size.height"
        :time-of="at => timeOf(at).text" :describe="words.describe" :name-of="nameOf" />

      <!-- 줌 바: 오른쪽 아래. 캔버스가 좁으면 타임라인 위로 비켜 선다(canvas.css). -->
      <div class="zoom-bar" role="group" aria-label="확대·축소">
        <button type="button" :disabled="cam.z <= ZOOM.min" aria-label="축소" title="축소 (Ctrl + −)" @click="zoomBy(1 / ZOOM_STEP)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <button type="button" class="zoom-level" :aria-label="`현재 배율 ${zoomLabel}, 누르면 100%로`" title="100%로 (Ctrl + 0)" @click="resetZoom">{{ zoomLabel }}</button>
        <button type="button" :disabled="cam.z >= ZOOM.max" aria-label="확대" title="확대 (Ctrl + ＋)" @click="zoomBy(ZOOM_STEP)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <span class="zoom-sep" aria-hidden="true" />
        <button type="button" aria-label="화면 맞춤" title="화면 맞춤: 모든 요소 보기" @click="fitAll">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></svg>
        </button>
      </div>
      <p v-if="past && replay.board.error" class="replay-error" role="alert">회의 기록이 맞지 않아요. 다시 불러와 주세요.</p>
      <CanvasTableEditor v-if="tableEdit" :table="tableEdit" :conflict="tableConflict"
        @save="saveTable" @close="tableEdit = null" />
    </div>
  </div>
</template>
