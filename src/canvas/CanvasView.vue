<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useCanvasStore } from './store.js'
import { pathData, strokeFromPoints } from './ops.js'
import CanvasToolbar from './CanvasToolbar.vue'

const BOARD = { width: 2000, height: 1200 }
const MEMO = { width: 180, height: 120 }
const SHAPE = { width: 140, height: 90 }

const store = useCanvasStore()
const tool = ref('select')
const selectedId = ref(null)
const board = ref(null)
const editor = ref(null)

// 조작 중에만 쓰는 로컬 표시 상태. 스토어에는 확정될 때 op 하나로만 들어간다.
const drag = ref(null) // { id, startX, startY, dx, dy, moved }
const draft = ref(null) // { type: 'rect'|'ellipse', x0, y0, x1, y1 } | { type: 'stroke', points }
const editing = ref(null) // { id: string|null, x, y, text }

const svgElements = computed(() => store.list.filter(el => el.type !== 'memo'))
const memos = computed(() => store.list.filter(el => el.type === 'memo'))

const draftBox = computed(() => {
  const d = draft.value
  if (!d || d.type === 'stroke') return null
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

function pos(el) {
  const d = drag.value
  return d && d.id === el.id ? { x: el.x + d.dx, y: el.y + d.dy } : { x: el.x, y: el.y }
}

function toBoard(e) {
  const r = board.value.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function hitId(target) {
  return target?.closest?.('[data-id]')?.dataset.id ?? null
}

// --- 메모 편집 ---

async function startEdit(id, x, y, text = '') {
  editing.value = { id, x, y, text }
  await nextTick()
  editor.value?.focus()
}

function commitEdit() {
  const ed = editing.value
  if (!ed) return
  editing.value = null
  if (ed.id === null) {
    if (!ed.text.trim()) return
    store.apply({ kind: 'create', element: { id: newId(), type: 'memo', x: ed.x, y: ed.y, ...MEMO, text: ed.text } })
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
    case 'select':
      selectedId.value = id
      if (el) drag.value = { id, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false }
      break
    case 'memo':
      if (el?.type === 'memo') startEdit(id, el.x, el.y, el.text)
      else startEdit(null, p.x, p.y)
      return
    case 'rect':
    case 'ellipse':
      draft.value = { type: tool.value, x0: p.x, y0: p.y, x1: p.x, y1: p.y }
      break
    case 'pen':
      draft.value = { type: 'stroke', points: [[p.x, p.y]] }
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
  } else if (f?.type === 'rect' || f?.type === 'ellipse') {
    // 거의 끌지 않았으면 클릭한 자리에 기본 크기로 만든다.
    const small = box.width < 5 && box.height < 5
    const shape = small ? { x: box.x, y: box.y, ...SHAPE } : box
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
  if (el?.type === 'memo') startEdit(el.id, el.x, el.y, el.text)
}

// --- 단축키 ---

const KEYS = { v: 'select', m: 'memo', r: 'rect', o: 'ellipse', p: 'pen', e: 'eraser' }

function onKeydown(e) {
  if (e.target.closest?.('textarea, input') || e.ctrlKey || e.metaKey || e.altKey) return
  const next = KEYS[e.key.toLowerCase()]
  if (next) tool.value = next
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  onPointerUp()
})
</script>

<template>
  <div class="canvas-page">
    <header>
      <CanvasToolbar v-model="tool" />
      <span class="count">요소 {{ store.list.length }}개</span>
    </header>

    <div class="scroller">
      <div
        ref="board"
        class="board"
        :class="`tool-${tool}`"
        :style="{ width: BOARD.width + 'px', height: BOARD.height + 'px' }"
        @pointerdown="onPointerDown"
        @dblclick="onDoubleClick"
      >
        <svg class="shapes" :width="BOARD.width" :height="BOARD.height">
          <g
            v-for="el in svgElements"
            :key="el.id"
            :data-id="el.id"
            :class="['shape', { selected: tool === 'select' && selectedId === el.id }]"
            :transform="`translate(${pos(el).x} ${pos(el).y})`"
          >
            <rect v-if="el.type === 'rect'" :width="el.width" :height="el.height" rx="6" />
            <ellipse
              v-else-if="el.type === 'ellipse'"
              :cx="el.width / 2"
              :cy="el.height / 2"
              :rx="el.width / 2"
              :ry="el.height / 2"
            />
            <template v-else-if="el.type === 'stroke'">
              <path class="ink" :d="pathData(el.points)" />
              <path class="hit" :d="pathData(el.points)" />
            </template>
          </g>

          <g class="draft">
            <rect v-if="draftBox && draft.type === 'rect'" v-bind="draftBox" rx="6" />
            <ellipse
              v-else-if="draftBox && draft.type === 'ellipse'"
              :cx="draftBox.x + draftBox.width / 2"
              :cy="draftBox.y + draftBox.height / 2"
              :rx="draftBox.width / 2"
              :ry="draftBox.height / 2"
            />
            <path v-else-if="draft?.type === 'stroke'" class="ink" :d="pathData(draft.points)" />
          </g>
        </svg>

        <div
          v-for="el in memos"
          v-show="editing?.id !== el.id"
          :key="el.id"
          :data-id="el.id"
          :class="['memo', { selected: tool === 'select' && selectedId === el.id }]"
          :style="{ left: pos(el).x + 'px', top: pos(el).y + 'px', width: el.width + 'px', minHeight: el.height + 'px' }"
        >{{ el.text }}</div>

        <textarea
          v-if="editing"
          ref="editor"
          v-model="editing.text"
          class="memo editor"
          placeholder="내용 입력 후 Enter (줄바꿈은 Shift+Enter)"
          :style="{ left: editing.x + 'px', top: editing.y + 'px', width: MEMO.width + 'px', height: MEMO.height + 'px' }"
          @keydown="onEditorKeydown"
          @blur="commitEdit"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  font-family: system-ui, sans-serif;
  color: #0a1831;
  background: #f5f7fb;
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
}
.count { font-size: 13px; color: #5b6578 }
.scroller {
  flex: 1;
  overflow: auto;
}
.board {
  position: relative;
  background: #fff radial-gradient(#d9dee8 1px, transparent 1px) 0 0 / 24px 24px;
  user-select: none;
  touch-action: none;
}
.tool-select { cursor: default }
.tool-memo { cursor: text }
.tool-rect, .tool-ellipse, .tool-pen { cursor: crosshair }
.tool-eraser { cursor: cell }

.shapes { position: absolute; inset: 0 }
.shape rect, .shape ellipse {
  fill: #e8f0ff;
  stroke: #3b6fd8;
  stroke-width: 2;
}
.shape .ink, .draft .ink {
  fill: none;
  stroke: #0a1831;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.shape .hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
  stroke-linecap: round;
  pointer-events: stroke;
}
.shape.selected rect, .shape.selected ellipse { stroke: #f08c00; stroke-width: 3 }
.shape.selected .ink { stroke: #f08c00 }
.draft { pointer-events: none }
.draft rect, .draft ellipse {
  fill: rgb(59 111 216 / 8%);
  stroke: #3b6fd8;
  stroke-dasharray: 6 4;
  stroke-width: 2;
}

.memo {
  position: absolute;
  box-sizing: border-box;
  padding: 10px 12px;
  background: #fff4b8;
  border-radius: 4px;
  box-shadow: 0 2px 6px rgb(10 24 49 / 15%);
  font-size: 14px;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.memo.selected { outline: 2px solid #f08c00 }
.editor {
  border: 0;
  outline: 2px solid #3b6fd8;
  resize: none;
  font: inherit;
  font-size: 14px;
  color: inherit;
  user-select: text;
}
</style>
