import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { applyOp } from './ops.js'

// 캔버스 요소의 원본 상태. 컴포넌트는 읽기만 하고, 바꿀 때는 apply(op)만 부른다.
function canvasState() {
  const elements = ref({})
  // 그리는 순서. 앞이 아래, 뒤가 위다.
  const order = ref([])
  const list = computed(() => order.value.map(id => elements.value[id]))

  function apply(op) {
    return applyOp({ elements: elements.value, order: order.value }, op)
  }

  function reset() {
    elements.value = {}
    order.value = []
  }

  return { elements, order, list, apply, reset }
}

export const useCanvasStore = defineStore('canvas', canvasState)
export const useWorkspaceCanvas = (userId, roomId) => defineStore(
  'canvas:' + userId + ':' + roomId, canvasState,
)()

// 회의 캔버스. 서버가 확정한 상태만 담는다(live.js). 회의를 열 때마다 서버에서 다시 채운다.
export const useMeetingCanvas = meetingId => defineStore('canvas:meeting:' + meetingId, canvasState)()
