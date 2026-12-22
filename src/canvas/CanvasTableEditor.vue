<script setup>
import { computed, onMounted, ref, useId } from 'vue'
import { TABLE_CELL_MIN, TABLE_LIMITS, clone, tableTextLength } from './schema.js'
import { editorTracks, moveTableTrack, sumTracks } from './tableLayout.js'

const props = defineProps({
  table: { type: Object, required: true },
  conflict: Boolean,
})
const emit = defineEmits(['save', 'close'])
const dialog = ref(null)
const titleId = useId()
const layout = ref({ cells: clone(props.table.cells), ...editorTracks(props.table) })
const cells = computed(() => layout.value.cells)
const columns = computed(() => layout.value.columnWidths)
const rows = computed(() => layout.value.rowHeights)
const tooLong = computed(() => tableTextLength(cells.value) > TABLE_LIMITS.totalLength)
const firstCell = props.table.cell ?? [0, 0]
const selected = ref(null)
const dragging = ref(null)
const dropTarget = ref(null)
let sizing = null

onMounted(() => dialog.value.showModal())

const tracks = axis => axis === 'row' ? rows.value : columns.value
const labelOf = axis => axis === 'row' ? '행' : '열'
const trackSize = (axis, index) => tracks(axis)[index]
const isSelected = (axis, index) => selected.value?.axis === axis && selected.value.index === index
const isDropTarget = (axis, index) => dropTarget.value?.axis === axis && dropTarget.value.index === index

function addRow() {
  if (rows.value.length >= TABLE_LIMITS.rows) return
  cells.value.push(Array(columns.value.length).fill(''))
  rows.value.push(44)
}

function addColumn() {
  if (columns.value.length >= TABLE_LIMITS.columns) return
  cells.value.forEach(row => row.push(''))
  columns.value.push(104)
}

function removeLast(axis) {
  const sizes = tracks(axis)
  if (sizes.length <= 1) return
  if (isSelected(axis, sizes.length - 1)) selected.value = null
  sizes.pop()
  if (axis === 'row') cells.value.pop()
  else cells.value.forEach(row => row.pop())
}

function move(axis, from, to) {
  if (from === to || to < 0 || to >= tracks(axis).length) return
  moveTableTrack(layout.value, axis, from, to)
  selected.value = { axis, index: to }
}

function moveSelected(delta) {
  const { axis, index } = selected.value
  move(axis, index, index + delta)
}

function startMove(axis, index, event) {
  dragging.value = { axis, index }
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', axis)
}

function dragOver(axis, index, event) {
  if (dragging.value?.axis !== axis) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  dropTarget.value = { axis, index }
}

function stopMove() {
  dragging.value = dropTarget.value = null
}

function drop(axis, index, event) {
  if (dragging.value?.axis !== axis) return
  event.preventDefault()
  move(axis, dragging.value.index, index)
  stopMove()
}

function setSize(axis, index, value) {
  const minimum = axis === 'row' ? TABLE_CELL_MIN.height : TABLE_CELL_MIN.width
  tracks(axis)[index] = Math.min(1_000_000, Math.max(minimum, Math.round(value)))
}

const pointerPosition = (axis, event) => axis === 'row' ? event.clientY : event.clientX

function startSize(axis, index, event) {
  if (event.button !== 0) return
  event.preventDefault()
  event.currentTarget.focus({ preventScroll: true })
  event.currentTarget.setPointerCapture(event.pointerId)
  sizing = { axis, index, pointerId: event.pointerId, origin: pointerPosition(axis, event), size: trackSize(axis, index) }
}

function resize(event) {
  if (!sizing || sizing.pointerId !== event.pointerId) return
  const { axis, index, origin, size } = sizing
  setSize(axis, index, size + pointerPosition(axis, event) - origin)
}

function resizeByKey(axis, index, event) {
  const keys = axis === 'row' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
  const direction = keys.indexOf(event.key)
  if (direction < 0) return
  event.preventDefault()
  setSize(axis, index, trackSize(axis, index) + (direction ? 8 : -8))
}

function save() {
  if (!props.conflict && !tooLong.value) emit('save', clone(layout.value))
}
</script>

<template>
  <dialog ref="dialog" class="chat-dialog table-editor" :aria-labelledby="titleId"
    @cancel.prevent="emit('close')" @keydown.stop>
    <form @submit.prevent="save">
      <h2 :id="titleId">{{ table.id == null ? '새 표' : '표 편집' }}</h2>
      <div class="table-controls" role="group" aria-label="표 크기">
        <button type="button" :disabled="rows.length === TABLE_LIMITS.rows" @click="addRow">행 추가</button>
        <button type="button" :disabled="columns.length === TABLE_LIMITS.columns" @click="addColumn">열 추가</button>
        <button type="button" :disabled="rows.length === 1" @click="removeLast('row')">마지막 행 삭제</button>
        <button type="button" :disabled="columns.length === 1" @click="removeLast('column')">마지막 열 삭제</button>
      </div>
      <p class="track-guide">번호를 끌어 순서를 바꾸고, 경계선을 끌어 행 높이와 열 너비를 조절하세요.</p>
      <div v-if="selected" class="table-controls" role="group" :aria-label="`${selected.index + 1}${labelOf(selected.axis)} 이동`">
        <button type="button" :disabled="selected.index === 0" @click="moveSelected(-1)">
          {{ selected.axis === 'row' ? '위로 이동' : '왼쪽으로 이동' }}
        </button>
        <button type="button" :disabled="selected.index === tracks(selected.axis).length - 1" @click="moveSelected(1)">
          {{ selected.axis === 'row' ? '아래로 이동' : '오른쪽으로 이동' }}
        </button>
      </div>
      <div class="table-scroll" tabindex="0" role="group" aria-label="표 내용">
        <table :style="{ width: sumTracks(columns) + 44 + 'px' }">
          <colgroup>
            <col style="width:44px">
            <col v-for="(width, c) in columns" :key="c" :style="{ width: width + 'px' }">
          </colgroup>
          <thead>
            <tr>
              <td></td>
              <th v-for="(_, c) in columns" :key="c" scope="col" :class="{ 'drop-target': isDropTarget('column', c) }"
                @dragover="dragOver('column', c, $event)" @drop="drop('column', c, $event)">
                <button type="button" class="track-order" draggable="true" :aria-pressed="isSelected('column', c)"
                  @click="selected = { axis: 'column', index: c }" @dragstart="startMove('column', c, $event)" @dragend="stopMove">
                  {{ c + 1 }}열
                </button>
                <button type="button" class="track-grip column-grip" :aria-label="`${c + 1}열 너비 조절`"
                  @pointerdown="startSize('column', c, $event)" @pointermove="resize" @lostpointercapture="sizing = null"
                  @keydown="resizeByKey('column', c, $event)" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in cells" :key="r" :style="{ height: rows[r] + 'px' }">
              <th scope="row" :class="{ 'drop-target': isDropTarget('row', r) }"
                @dragover="dragOver('row', r, $event)" @drop="drop('row', r, $event)">
                <button type="button" class="track-order" draggable="true" :aria-pressed="isSelected('row', r)"
                  @click="selected = { axis: 'row', index: r }" @dragstart="startMove('row', r, $event)" @dragend="stopMove">
                  {{ r + 1 }}행
                </button>
                <button type="button" class="track-grip row-grip" :aria-label="`${r + 1}행 높이 조절`"
                  @pointerdown="startSize('row', r, $event)" @pointermove="resize" @lostpointercapture="sizing = null"
                  @keydown="resizeByKey('row', r, $event)" />
              </th>
              <td v-for="(_, c) in row" :key="c">
                <textarea v-model="row[c]" :maxlength="TABLE_LIMITS.cellLength" rows="1"
                  :aria-label="`${r + 1}행 ${c + 1}열`" :autofocus="r === firstCell[0] && c === firstCell[1]"
                  :style="{ height: (rows[r] - 4) + 'px' }" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="conflict" role="alert">편집하는 동안 표가 바뀌었어요. 작성한 내용을 복사한 뒤 표를 다시 열어 주세요.</p>
      <p v-else-if="tooLong" role="alert">표의 전체 내용은 {{ TABLE_LIMITS.totalLength.toLocaleString('ko-KR') }}자까지 저장할 수 있어요.</p>
      <footer>
        <button type="button" @click="emit('close')">취소</button>
        <button class="save-table" type="submit" :disabled="conflict || tooLong">{{ table.id == null ? '표 만들기' : '저장' }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.table-editor{box-sizing:border-box;width:min(650px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:16px}
form{display:grid;gap:12px;min-width:0}
h2{margin:0;font-size:20px}
.table-controls,footer{display:flex;flex-wrap:wrap;gap:6px}
footer{justify-content:flex-end}
.table-editor button{padding:5px 9px;border:1px solid var(--line-strong);background:white;font-size:13px}
.table-editor .save-table{border-color:var(--ink);background:var(--sun)}
.table-editor button:disabled{opacity:.45;cursor:default;transform:none}
.table-scroll{max-height:50dvh;overflow:auto;border:1px solid var(--line);border-radius:8px}
table{table-layout:fixed;border-collapse:separate;border-spacing:0;white-space:nowrap}
th{position:relative;padding:2px 7px 2px 2px;background:var(--subtle);color:var(--muted)}
thead th{border-right:1px solid var(--line-strong)}
tbody th{border-bottom:1px solid var(--line-strong)}
th.drop-target{background:var(--sky)}
.table-editor .track-order{width:100%;padding:2px 0;border:0;background:transparent;font-size:12px;cursor:grab}
.table-editor .track-order[aria-pressed=true]{background:var(--sun);color:var(--ink)}
.table-editor .track-grip{position:absolute;z-index:1;padding:0;border:0;background:transparent;touch-action:none;transform:none}
.table-editor .column-grip{top:0;right:-4px;bottom:0;width:9px;cursor:col-resize}
.table-editor .row-grip{left:0;right:0;bottom:-4px;height:9px;cursor:row-resize}
.track-grip:hover,.track-grip:focus-visible{background:var(--sky)}
td{padding:2px}
textarea{display:block;box-sizing:border-box;width:100%;padding:4px 5px;resize:none;border:1px solid var(--line-strong);
  border-radius:5px;background:white;color:var(--ink);font:inherit;font-size:14px}
.track-guide{margin:0;color:var(--muted);font-size:12px}
p[role=alert]{margin:0;color:var(--danger-ink);font-size:13px}
</style>
