<script setup>
import { computed, onMounted, ref, useId } from 'vue'
import { TABLE_LIMITS, clone, tableTextLength } from './schema.js'

const props = defineProps({
  table: { type: Object, required: true },
  conflict: Boolean,
})
const emit = defineEmits(['save', 'close'])
const dialog = ref(null)
const titleId = useId()
const cells = ref(clone(props.table.cells))
const columns = computed(() => cells.value[0].length)
const tooLong = computed(() => tableTextLength(cells.value) > TABLE_LIMITS.totalLength)
const firstCell = props.table.cell ?? [0, 0]

onMounted(() => dialog.value.showModal())

function addRow() {
  if (cells.value.length < TABLE_LIMITS.rows) cells.value.push(Array(columns.value).fill(''))
}

function addColumn() {
  if (columns.value < TABLE_LIMITS.columns) cells.value.forEach(row => row.push(''))
}

function save() {
  if (!props.conflict && !tooLong.value) emit('save', clone(cells.value))
}
</script>

<template>
  <dialog ref="dialog" class="chat-dialog table-editor" :aria-labelledby="titleId"
    @cancel.prevent="emit('close')" @keydown.stop>
    <form @submit.prevent="save">
      <h2 :id="titleId">{{ table.id == null ? '새 표' : '표 편집' }}</h2>
      <div class="table-controls" role="group" aria-label="표 크기">
        <button type="button" :disabled="cells.length === TABLE_LIMITS.rows" @click="addRow">행 추가</button>
        <button type="button" :disabled="columns === TABLE_LIMITS.columns" @click="addColumn">열 추가</button>
        <button type="button" :disabled="cells.length === 1" @click="cells.pop()">마지막 행 삭제</button>
        <button type="button" :disabled="columns === 1" @click="cells.forEach(row => row.pop())">마지막 열 삭제</button>
      </div>
      <div class="table-scroll" tabindex="0" role="group" aria-label="표 내용">
        <table>
          <thead>
            <tr>
              <td></td>
              <th v-for="column in columns" :key="column" scope="col">{{ column }}열</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in cells" :key="r">
              <th scope="row">{{ r + 1 }}행</th>
              <td v-for="(_, c) in row" :key="c">
                <textarea v-model="row[c]" :maxlength="TABLE_LIMITS.cellLength" rows="2"
                  :aria-label="`${r + 1}행 ${c + 1}열`" :autofocus="r === firstCell[0] && c === firstCell[1]" />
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
table{width:100%;border-collapse:collapse;white-space:nowrap}
th{padding:5px 8px;color:var(--muted);font-size:12px;font-weight:600}
td{padding:2px}
textarea{display:block;width:100%;min-width:92px;padding:5px 6px;resize:vertical;border:1px solid var(--line-strong);
  border-radius:5px;background:white;color:var(--ink);font:inherit;font-size:14px}
p[role=alert]{margin:0;color:var(--danger-ink);font-size:13px}
</style>
