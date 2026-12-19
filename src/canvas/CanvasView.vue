<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useCanvasStore, useWorkspaceCanvas } from './store.js'
import { arrowFromPoints, pathData, strokeFromPoints } from './ops.js'
import { COLORS, defaultsFor } from './schema.js'
import { TOOL_BY_KEY } from './tools.js'
import { handlesFor, resizeChanges } from './geometry.js'
import CanvasToolbar from './CanvasToolbar.vue'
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
  meetingId: { type: Number, default: null },
  userId: { type: Number, default: null },
})
const store = props.workspaceId == null
  ? useCanvasStore()
  : useWorkspaceCanvas(props.userId, props.workspaceId, props.meetingId)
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
  if (d && d.id === el.id) return { ...el, x: el.x + d.dx, y: el.y + d.dy }
  const r = resize.value
  if (r?.changes && r.id === el.id) return { ...el, ...r.changes }
  return el
}

const shown = computed(() => store.list.map(display))

// 선택 도구로 고른 요소에만 크기 조절 손잡이를 보여 준다.
const handles = computed(() => {
  const el = store.elements[selectedId.value]
  if (tool.value !== 'select' || editing.value || !el) return []
  return handlesFor(display(el))
})

// 글자 요소의 모양. 속성표의 값(색 이름, 글씨 크기, 정렬)을 CSS로 옮긴다.
// 메모, 텍스트에 속성을 더하면 여기에도 한 줄 더한다.
function textStyle(el) {
  return {
    color: COLORS[el.textColor],
    fontSize: el.fontSize + 'px',
    textAlign: el.textAlign,
    background: el.fill && COLORS[el.fill],
  }
}

function boxStyle(el) {
  const size = el.type === 'memo' || el.type === 'text'
    ? { width: el.width + 'px', minHeight: el.height + 'px' }
    : { width: el.width + 'px', height: el.height + 'px' }
  return { left: el.x + 'px', top: el.y + 'px', ...size, ...(isWriting(el) ? textStyle(el) : {}) }
}

// 화살표 머리: 마지막 점에서 선 방향 반대로 두 갈래를 긋는다.
function arrowHead(points) {
  if (points.length < 2) return ''
  const [x0, y0] = points[0]
  const [x1, y1] = points[points.length - 1]
  const angle = Math.atan2(y1 - y0, x1 - x0)
  const len = 16
  const wing = a => `${x1 - len * Math.cos(a)} ${y1 - len * Math.sin(a)}`
  return `M${wing(angle - 0.5)} L${x1} ${y1} L${wing(angle + 0.5)}`
}

function toBoard(e) {
  const r = board.value.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function hitId(target) {
  return target?.closest?.('[data-id]')?.dataset.id ?? null
}

const isWriting = el => el.type === 'memo' || el.type === 'text'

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
    store.apply({ kind: 'create', element: { id: newId(), type, x, y, width, height, text } })
  } else if (store.elements[ed.id] && store.elements[ed.id].text !== ed.text) {
    store.apply({ kind: 'update', id: ed.id, changes: { text: ed.text } })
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
  const el = id && store.elements[id]

  switch (tool.value) {
    case 'select': {
      const handle = e.target.closest('[data-handle]')?.dataset.handle
      if (handle && store.elements[selectedId.value]) {
        resize.value = { id: selectedId.value, handle, startX: e.clientX, startY: e.clientY, changes: null }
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
    case 'pen':
      draft.value = { type: 'stroke', points: [[Math.round(p.x), Math.round(p.y)]] }
      break
    case 'eraser':
      erase(id)
      draft.value = { type: 'erasing' }
      break
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e) {
  const r = resize.value
  if (r) {
    const el = store.elements[r.id]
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
  if (f.type === 'stroke') f.points.push([Math.round(p.x), Math.round(p.y)])
  else Object.assign(f, { x1: p.x, y1: p.y })
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)

  const r = resize.value
  resize.value = null
  if (r?.changes && store.elements[r.id]) store.apply({ kind: 'update', id: r.id, changes: r.changes })

  const d = drag.value
  drag.value = null
  if (d?.moved && store.elements[d.id]) {
    const el = store.elements[d.id]
    store.apply({
      kind: 'update',
      id: d.id,
      changes: { x: Math.max(0, Math.round(el.x + d.dx)), y: Math.max(0, Math.round(el.y + d.dy)) },
    })
  }

  const f = draft.value
  const box = draftBox.value
  draft.value = null
  if (f?.type === 'stroke') {
    store.apply({ kind: 'create', element: strokeFromPoints(newId(), f.points) })
  } else if (f?.type === 'arrow') {
    // 거의 끌지 않은 화살표는 만들지 않는다. 방향을 알 수 없어서다.
    if (Math.hypot(f.x1 - f.x0, f.y1 - f.y0) < 8) return
    const from = [Math.round(f.x0), Math.round(f.y0)]
    const to = [Math.round(f.x1), Math.round(f.y1)]
    store.apply({ kind: 'create', element: arrowFromPoints(newId(), from, to) })
  } else if (box) {
    // 거의 끌지 않았으면 클릭한 자리에 기본 크기로 만든다.
    const small = box.width < 5 && box.height < 5
    const shape = small ? { x: box.x, y: box.y, ...SIZE.shape } : box
    store.apply({ kind: 'create', element: { id: newId(), type: f.type, ...roundBox(shape) } })
  }
}

function roundBox({ x, y, width, height }) {
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

function erase(id) {
  if (!id || !store.elements[id]) return
  if (selectedId.value === id) selectedId.value = null
  store.apply({ kind: 'delete', id })
}

function onDoubleClick(e) {
  if (tool.value !== 'select') return
  const el = store.elements[hitId(e.target)]
  if (el && isWriting(el)) editExisting(el)
}

// --- 단축키 ---

function onKeydown(e) {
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
      <span class="count">요소 {{ store.list.length }}개</span>

      <div class="scroller">
        <div
          ref="board"
          class="board"
          :class="`tool-${tool}`"
          :style="{ width: BOARD.width + 'px', height: BOARD.height + 'px' }"
          @pointerdown="onPointerDown"
          @dblclick="onDoubleClick"
        >
          <p v-if="!store.list.length && !editing" class="empty">메모나 펜으로 회의를 시작해 보세요.</p>

          <!-- 모든 요소를 order 순서대로 그린다. 나중에 만든 것이 위에 온다. -->
          <div
            v-for="el in shown"
            v-show="editing?.id !== el.id"
            :key="el.id"
            :data-id="el.id"
            :class="['el', el.type, { selected: tool === 'select' && selectedId === el.id }]"
            :style="boxStyle(el)"
          >
            <template v-if="isWriting(el)">{{ el.text }}</template>
            <svg v-else :width="Math.max(el.width, 1)" :height="Math.max(el.height, 1)">
              <rect v-if="el.type === 'rect'" class="shape" :style="{ fill: COLORS[el.fill] }" :width="el.width" :height="el.height" rx="10" />
              <ellipse
                v-else-if="el.type === 'ellipse'"
                class="shape"
                :style="{ fill: COLORS[el.fill] }"
                :cx="el.width / 2"
                :cy="el.height / 2"
                :rx="el.width / 2"
                :ry="el.height / 2"
              />
              <template v-else>
                <path class="ink" :d="pathData(el.points)" />
                <path v-if="el.type === 'arrow'" class="ink" :d="arrowHead(el.points)" />
                <path class="hit" :d="pathData(el.points)" />
              </template>
            </svg>
          </div>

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
          </svg>

          <div
            v-for="h in handles"
            :key="h.name"
            :data-handle="h.name"
            :class="['handle', h.name, { outset: isWriting(store.elements[selectedId]) }]"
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
