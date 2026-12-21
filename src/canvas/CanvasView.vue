<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useCanvasStore, useMeetingCanvas, useWorkspaceCanvas } from './store.js'
import { arrowFromPoints, limitPoints, pathData, strokeFromPoints } from './ops.js'
import { useLiveCanvas } from './live.js'
import { useAuthStore } from '../auth/store.js'
import { defaultsFor } from './schema.js'
import { arrowHead, isWriting, textStyle } from './render.js'
import { TOOL_BY_KEY } from './tools.js'
import { handlesFor, resizeChanges } from './geometry.js'
import CanvasToolbar from './CanvasToolbar.vue'
import CanvasElement from './CanvasElement.vue'
import { restoredElement } from '../replay/meetingReplay.js'
import './canvas.css'

const BOARD = { width: 2000, height: 1200 }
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
  // 복기 화면이 위에 떠 있는 동안. 보드는 뒤에서 실시간으로 계속 맞추지만 단축키로 편집되지 않게 막는다.
  paused: { type: Boolean, default: false },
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
// 화면이 읽는 요소들. 회의면 확정된 보드에 확정 전 내 편집을 겹친 모습이다.
const els = computed(() => (live ? live.view.value.elements : store.elements))
const list = computed(() => (live ? live.view.value.list : store.list))
// 요소를 바꾸는 유일한 길. 회의면 서버로 보내고, 아니면 바로 스토어에 넣는다.
const commit = (op, opId) => (live ? live.commit(op, opId) : store.apply(op))
// 새로 만든 요소가 서버 ID를 받으면 임시 ID를 서버 ID로 바꿔 읽는다.
const rid = id => (live && id != null ? live.resolveId(id) : id)
const tool = ref('select')
const selectedId = ref(null)
const board = ref(null)
const editor = ref(null)

// 조작 중에만 쓰는 로컬 표시 상태. 스토어에는 확정될 때 op 하나로만 들어간다.
const drag = ref(null) // { id, startX, startY, dx, dy, moved }
const resize = ref(null) // { id, handle, startX, startY, changes }
const draft = ref(null) // 사각형/원/화살표 { type, x0, y0, x1, y1 } | 펜 { type: 'stroke', points } | { type: 'erasing' }
const editing = ref(null) // { id: string|null, type: 'memo'|'text', x, y, width, height, text }

const draftBox = computed(() => {
  const d = draft.value
  if (d?.type !== 'rect' && d?.type !== 'ellipse') return null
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
  if (d && rid(d.id) === el.id) return { ...el, x: el.x + d.dx, y: el.y + d.dy }
  const r = resize.value
  if (r?.changes && rid(r.id) === el.id) return { ...el, ...r.changes }
  return el
}

const shown = computed(() => list.value.map(display))

// 선택 도구로 고른 요소에만 크기 조절 손잡이를 보여 준다.
const handles = computed(() => {
  const el = els.value[rid(selectedId.value)]
  if (tool.value !== 'select' || editing.value || !el) return []
  return handlesFor(display(el))
})

// 글자 요소의 모양. 속성표의 값(색 이름, 글씨 크기, 정렬)을 CSS로 옮긴다.
// 메모, 텍스트에 속성을 더하면 여기에도 한 줄 더한다.
function toBoard(e) {
  const r = board.value.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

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
  startEdit({ ...el })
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
    commit({ kind: 'create', element: { id: newId(), type, x, y, width, height, text } })
  } else if (els.value[rid(ed.id)] && els.value[rid(ed.id)].text !== ed.text) {
    commit({ kind: 'update', id: rid(ed.id), changes: { text: ed.text } })
  }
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

function onPointerDown(e) {
  if (e.button !== 0 || e.target.closest('textarea')) return
  e.preventDefault()
  commitEdit()

  const p = toBoard(e)
  const id = hitId(e.target)
  const el = id && els.value[id]

  switch (tool.value) {
    case 'select': {
      const handle = e.target.closest('[data-handle]')?.dataset.handle
      if (handle && els.value[rid(selectedId.value)]) {
        resize.value = { id: rid(selectedId.value), handle, startX: e.clientX, startY: e.clientY, changes: null }
        break
      }
      selectedId.value = id
      if (el) drag.value = { id, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false }
      break
    }
    case 'memo':
    case 'text':
      if (el && isWriting(el)) editExisting(el)
      else editNew(tool.value, p)
      return
    case 'rect':
    case 'ellipse':
    case 'arrow':
      draft.value = { type: tool.value, x0: p.x, y0: p.y, x1: p.x, y1: p.y }
      break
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
}

function onPointerMove(e) {
  const r = resize.value
  if (r) {
    const el = els.value[rid(r.id)]
    if (el) r.changes = resizeChanges(el, r.handle, e.clientX - r.startX, e.clientY - r.startY)
    return
  }
  const d = drag.value
  if (d) {
    d.dx = e.clientX - d.startX
    d.dy = e.clientY - d.startY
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
  else Object.assign(f, { x1: p.x, y1: p.y })
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)

  const r = resize.value
  resize.value = null
  if (r?.changes && els.value[rid(r.id)]) commit({ kind: 'update', id: rid(r.id), changes: r.changes })

  const d = drag.value
  drag.value = null
  if (d?.moved && els.value[rid(d.id)]) {
    const el = els.value[rid(d.id)]
    commit({
      kind: 'update',
      id: rid(d.id),
      changes: { x: Math.max(0, Math.round(el.x + d.dx)), y: Math.max(0, Math.round(el.y + d.dy)) },
    })
  }

  const f = draft.value
  const box = draftBox.value
  draft.value = null
  if (f?.type === 'stroke') {
    const element = strokeFromPoints(newId(), limitPoints(f.points))
    if (live) live.endStroke(element)
    else commit({ kind: 'create', element })
  } else if (f?.type === 'arrow') {
    // 거의 끌지 않은 화살표는 만들지 않는다. 방향을 알 수 없어서다.
    if (Math.hypot(f.x1 - f.x0, f.y1 - f.y0) < 8) return
    const from = [Math.round(f.x0), Math.round(f.y0)]
    const to = [Math.round(f.x1), Math.round(f.y1)]
    commit({ kind: 'create', element: arrowFromPoints(newId(), from, to) })
  } else if (box) {
    // 거의 끌지 않았으면 클릭한 자리에 기본 크기로 만든다.
    const small = box.width < 5 && box.height < 5
    const shape = small ? { x: box.x, y: box.y, ...SIZE.shape } : box
    commit({ kind: 'create', element: { id: newId(), type: f.type, ...roundBox(shape) } })
  }
}

function roundBox({ x, y, width, height }) {
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

function erase(id) {
  id = rid(id)
  if (!id || !els.value[id]) return
  if (rid(selectedId.value) === id) selectedId.value = null
  commit({ kind: 'delete', id })
}

function onDoubleClick(e) {
  if (tool.value !== 'select') return
  const el = els.value[hitId(e.target)]
  if (el && isWriting(el)) editExisting(el)
}

// --- 단축키 ---

function onKeydown(e) {
  if (props.paused) return
  if (e.target.closest?.('textarea, input') || e.ctrlKey || e.metaKey || e.altKey) return
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId.value) {
    e.preventDefault()
    return erase(selectedId.value)
  }
  if (e.key === 'Escape') {
    selectedId.value = null
    return
  }
  const next = TOOL_BY_KEY[e.key.toLowerCase()]
  if (next) tool.value = next
}

// 복기로 들어가면 쓰던 메모는 저장하고, 끌던 것과 선택은 내려놓는다.
watch(() => props.paused, paused => {
  if (!paused) return
  commitEdit()
  onPointerUp()
  selectedId.value = null
})

// 복기에서 고른 과거 요소를 현재 보드에 새 요소로 만든다(F-018). 새 생성 이벤트로 기록되고 과거 기록은 그대로다.
// 같은 요소가 아직 보드에 있으면 겹치지 않게 restoredElement가 조금 비켜 놓는다.
function restore(el) {
  const element = restoredElement(el, { newId, exists: Boolean(els.value[el.id]) })
  commit({ kind: 'create', element })
  tool.value = 'select'
  selectedId.value = element.id
  return element.id
}
defineExpose({ restore })

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  onPointerUp()
})

// 프로토타입 keysHelp와 같은 형식. 도구 단축키는 도구 버튼에 올리면 보인다.
const KEYS_HELP = [
  ['클릭', '선택'],
  ['드래그', '선택한 것 옮기기'],
  ['모서리 드래그', '크기 바꾸기'],
  ['더블클릭', '내용 수정'],
  ['Delete', '선택 삭제'],
  ['Esc', '선택 해제'],
  ['Shift + Enter', '메모 줄바꿈'],
]
// '+', '/', ','는 키가 아니라 이음 기호로 그린다.
const keyParts = k => k.split(/\s*([+/,])\s*/).map(w => ({ w, sep: /^[+,/]$/.test(w) }))
</script>

<template>
  <div class="canvas-page">
    <div class="canvas dots">
      <div class="keys">
        <button type="button" aria-label="단축키 도움말" aria-describedby="keys-list">?</button>
        <dl id="keys-list" role="tooltip">
          <template v-for="[k, v] in KEYS_HELP" :key="k">
            <dt><template v-for="(p, i) in keyParts(k)" :key="i"><i v-if="p.sep">{{ p.w }}</i><kbd v-else>{{ p.w }}</kbd></template></dt>
            <dd>{{ v }}</dd>
          </template>
        </dl>
      </div>
      <CanvasToolbar v-model="tool" />
      <span class="count">
        <b v-if="live && live.status.value !== 'live'" class="live-state" role="status">
          {{ live.status.value === 'connecting' ? '연결하는 중' : live.status.value === 'offline' ? '연결 끊김, 다시 연결하는 중' : '연결 종료' }}
        </b>
        요소 {{ list.length }}개
      </span>
      <p v-if="live?.notice.value" class="live-notice" role="alert">{{ live.notice.value }}</p>

      <div class="scroller">
        <div
          ref="board"
          class="board"
          :class="`tool-${tool}`"
          :style="{ width: BOARD.width + 'px', height: BOARD.height + 'px' }"
          @pointerdown="onPointerDown"
          @pointermove="onBoardPointerMove"
          @dblclick="onDoubleClick"
        >
          <p v-if="!list.length && !editing" class="empty">메모나 펜으로 회의를 시작해 보세요.</p>

          <!-- 모든 요소를 order 순서대로 그린다. 나중에 만든 것이 위에 온다. -->
          <CanvasElement
            v-for="el in shown"
            v-show="rid(editing?.id) !== el.id"
            :key="el.id"
            :el="el"
            :class="{ selected: tool === 'select' && rid(selectedId) === el.id }"
          />

          <svg class="draft" :width="BOARD.width" :height="BOARD.height">
            <rect v-if="draftBox && draft.type === 'rect'" v-bind="draftBox" rx="10" />
            <ellipse
              v-else-if="draftBox && draft.type === 'ellipse'"
              :cx="draftBox.x + draftBox.width / 2"
              :cy="draftBox.y + draftBox.height / 2"
              :rx="draftBox.width / 2"
              :ry="draftBox.height / 2"
            />
            <template v-else-if="draft?.type === 'arrow'">
              <path class="ink" :d="pathData([[draft.x0, draft.y0], [draft.x1, draft.y1]])" />
              <path class="ink" :d="arrowHead([[draft.x0, draft.y0], [draft.x1, draft.y1]])" />
            </template>
            <path v-else-if="draft?.type === 'stroke'" class="ink" :d="pathData(draft.points)" />
            <!-- 다른 참여자가 그리는 중인 펜. 저장되면 확정 획으로 바뀐다. -->
            <path v-for="s in live?.strokes.value" :key="s.key" class="ink remote" :style="{ stroke: s.color }" :d="pathData(s.points)" />
          </svg>

          <div
            v-for="c in live?.cursors.value"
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
            v-if="editing"
            ref="editor"
            v-model="editing.text"
            :class="['el', 'editor', editing.type]"
            :placeholder="editing.type === 'memo' ? '내용 입력 후 Enter' : '텍스트 입력 후 Enter'"
            :style="{ left: editing.x + 'px', top: editing.y + 'px', width: editing.width + 'px', height: editing.height + 'px', ...textStyle(editing) }"
            @keydown="onEditorKeydown"
            @blur="commitEdit"
          />
        </div>
      </div>
    </div>
  </div>
</template>
