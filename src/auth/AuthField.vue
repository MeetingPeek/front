<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  name: String,
  label: String,
  type: { type: String, default: 'text' },
  autocomplete: String,
  placeholder: { type: String, default: '' },
  invalid: Boolean,
  // rules.js의 정리 함수. 없으면 입력한 그대로 둡니다.
  clean: { type: Function, default: raw => ({ value: raw, hint: '' }) },
})
const model = defineModel({ type: String })
const shown = ref(model.value)
const hint = ref('')
watch(model, value => { shown.value = value })

// 한글 조합 중에 칸을 고치면 입력이 깨지므로 안내만 먼저 띄우고, 조합이 끝나면(compositionend) 정리합니다.
function onInput(e) {
  const el = e.target
  const raw = el.value
  const result = props.clean(raw)
  hint.value = result.hint
  shown.value = raw
  if (e.isComposing) return
  if (result.value !== raw) {
    const caret = props.clean(raw.slice(0, el.selectionStart)).value.length
    el.value = result.value
    el.setSelectionRange(caret, caret)
    shown.value = result.value
  }
  model.value = result.value
}
</script>

<template>
  <div class="field">
    <label>{{ label }}
      <input :value="shown" :name="name" :type="type" :autocomplete="autocomplete"
        :placeholder="placeholder" :aria-invalid="invalid ? 'true' : undefined" :aria-describedby="`${name}-hint`"
        @input="onInput" @compositionend="onInput">
    </label>
    <p :id="`${name}-hint`" class="field-hint" role="status">{{ hint }}</p>
  </div>
</template>
