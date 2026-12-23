<script setup>
// 보드 위의 점선 초안. 끌어서 옮기고, X로 빼고, 메모와 텍스트는 더블클릭해 고친다. 나에게만 보인다(boardPlan.js).
import { computed, nextTick, ref, watch } from 'vue'
import CanvasElement from '../canvas/CanvasElement.vue'
import { arrowFromPoints, pathData } from '../canvas/ops.js'
import { arrowHead, isWriting, textStyle } from '../canvas/render.js'
import { DRAFT_TEXT_MAX, draftArrow, draftElement, useBoardPlan } from './boardPlan.js'
import PeekIcon from './PeekIcon.vue'

const props = defineProps({
  meetingId: { type: Number, required: true },
  zoom: { type: Number, required: true },
  pinching: Boolean, // 두 손가락으로 확대하는 중
})
const plan = useBoardPlan(props.meetingId)
const editing = ref(null) // { draftId, text }
const editor = ref(null)

const cards = computed(() => plan.drafts.map(draft => ({
  draft,
  // 바깥 상자가 위치를 잡으므로 요소는 상자의 왼쪽 위에 그린다.
  el: { ...draftElement(draft), id: 'draft:' + draft.draftId, x: 0, y: 0 },
  label: `점선 초안 ${draft.title || (draft.type === 'table' ? '표' : '메모')}`,
})))
const lines = computed(() => {
  const byId = new Map(plan.drafts.map(draft => [draft.draftId, draft]))
  return plan.arrows.map(({ fromDraftId, toDraftId }) => {
    const { from, to } = draftArrow(byId.get(fromDraftId), byId.get(toDraftId))
    const points = [[from.x, from.y], [to.x, to.y]]
    return { key: fromDraftId + '>' + toDraftId, line: pathData(points), head: arrowHead(points) }
  })
})

let stopDrag = null
function startDrag(e, { draftId, x, y }) {
  if (e.button !== 0 || e.target.closest('button, textarea')) return
  const move = m => plan.moveDraft(draftId,
    Math.round(x + (m.clientX - e.clientX) / props.zoom), Math.round(y + (m.clientY - e.clientY) / props.zoom))
  const stop = stopDrag = () => {
    stopDrag = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}

// 두 번째 손가락이 닿으면 초안은 놓고 화면만 확대한다.
watch(() => props.pinching, on => { if (on) stopDrag?.() }, { flush: 'sync' })

async function startEdit(draft) {
  if (!isWriting(draft) || editing.value?.draftId === draft.draftId) return
  editing.value = { draftId: draft.draftId, text: draft.text }
  await nextTick()
  editor.value?.[0]?.focus()
}

function saveEdit() {
  const done = editing.value
  editing.value = null
  if (done) plan.editDraftText(done.draftId, done.text)
}

// 보드의 메모와 같다: Enter로 끝내고 Shift + Enter로 줄을 바꾼다. 한글 조합 중 엔터는 글자 확정용이다.
function onKeydown(e) {
  if (e.isComposing) return
  if (e.key === 'Escape') editing.value = null
  else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    saveEdit()
  }
}
</script>

<template>
  <svg v-if="lines.length" class="draft peek-draft-lines" width="1" height="1" aria-hidden="true">
    <g v-for="line in lines" :key="line.key">
      <path class="ink dashed" :d="line.line" />
      <path class="ink" :d="line.head" />
    </g>
  </svg>
  <!-- 여기서 누른 것은 캔버스(화면 이동, 선택, 그리기)로 보내지 않는다. -->
  <div v-for="{ draft, el, label } in cards" :key="draft.draftId" class="peek-draft" role="group" :aria-label="label"
    :data-draft="draft.draftId"
    :style="{ left: draft.x + 'px', top: draft.y + 'px', width: draft.width + 'px', height: draft.height + 'px' }"
    @pointerdown.stop="startDrag($event, draft)" @dblclick.stop="startEdit(draft)" @contextmenu.stop.prevent>
    <textarea v-if="editing?.draftId === draft.draftId" ref="editor" v-model="editing.text" :class="['el', 'editor', el.type]"
      :style="{ width: draft.width + 'px', minHeight: draft.height + 'px', ...textStyle(el) }" :maxlength="DRAFT_TEXT_MAX"
      aria-label="초안 내용" @keydown.stop="onKeydown" @blur="saveEdit" />
    <CanvasElement v-else :el="el" />
    <button type="button" class="peek-draft-drop" :aria-label="`${label} 빼기`" title="이 초안 빼기" @click="plan.dropDraft(draft.draftId)">
      <PeekIcon d="M6 6l12 12M18 6 6 18" />
    </button>
  </div>
</template>
