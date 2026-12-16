import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { applyOp } from './ops.js'

// 캔버스 요소의 원본 상태. 컴포넌트는 읽기만 하고, 바꿀 때는 apply(op)만 부른다.
export const useCanvasStore = defineStore('canvas', () => {
  const elements = ref({})
  // 객체 키 순서(생성 순서)가 그리는 순서다.
  const list = computed(() => Object.values(elements.value))

  function apply(op) {
    return applyOp(elements.value, op)
  }

  function reset() {
    elements.value = {}
  }

  return { elements, list, apply, reset }
})
