<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { request } from '../http.js'

const draft = defineModel({ type: String, required: true })
const props = defineProps({
  token: { type: String, required: true },
  maxLength: { type: Number, required: true },
  blocked: Boolean,
})
const button = ref(null)
const loading = ref(false)
const suggestion = ref(null)
const message = ref('')
const failed = ref(false)
const disabled = computed(() => props.blocked || !props.token || !draft.value.trim()
  || draft.value.length > props.maxLength || loading.value)
let revision = 0

function reset() {
  revision += 1
  loading.value = false
  suggestion.value = null
  message.value = ''
  failed.value = false
}

watch([draft, () => props.token, () => props.blocked], reset, { flush: 'sync' })
onBeforeUnmount(reset)

async function check() {
  if (disabled.value) return
  reset()
  const current = revision
  const text = draft.value
  loading.value = true
  try {
    const result = await request('/api/ai/proofread', {
      method: 'POST', body: { text }, token: props.token,
    })
    if (current !== revision) return
    const corrected = result?.correctedText
    if (typeof corrected !== 'string' || !corrected.trim()) throw new Error()
    if (corrected.length > props.maxLength) {
      failed.value = true
      message.value = `교정 결과가 ${props.maxLength}자 제한을 넘어요.`
    } else if (corrected === text) {
      message.value = '교정할 부분이 없어요.'
    } else {
      suggestion.value = corrected
    }
  } catch (error) {
    if (current !== revision) return
    failed.value = true
    message.value = error.status === 401
      ? '다시 로그인한 뒤 교정해 주세요.'
      : '지금은 맞춤법을 교정할 수 없어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    if (current === revision) loading.value = false
  }
}

function dismiss() {
  button.value?.focus()
  suggestion.value = null
}

function apply() {
  if (suggestion.value === null || props.blocked) return
  const corrected = suggestion.value
  dismiss()
  draft.value = corrected
}
</script>

<template>
  <div class="proofread">
    <button ref="button" type="button" class="proofread-button" :aria-disabled="disabled" @click="check">
      {{ loading ? '교정 중…' : '맞춤법 교정' }}
    </button>
    <p v-if="message" class="proofread-message" :class="{ failed }" role="status">{{ message }}</p>
    <div v-if="suggestion !== null" class="proofread-result">
      <p class="proofread-preview" aria-label="교정 제안" tabindex="0">{{ suggestion }}</p>
      <div class="proofread-actions">
        <button type="button" class="proofread-button" @click="dismiss">취소</button>
        <button type="button" class="proofread-button confirm" @click="apply">적용</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.proofread {
  display: grid;
  justify-items: start;
  gap: 4px;
  color: var(--ink);
  font: 600 13px/1.4 var(--font);
}
.proofread-button {
  min-height: 28px;
  padding: 3px 8px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  background: white;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.proofread-button[aria-disabled="true"] { opacity: .55; cursor: default; }
.proofread-button:focus-visible, .proofread-preview:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.proofread-message { margin: 0; color: var(--muted); overflow-wrap: anywhere; }
.proofread-message.failed { color: var(--danger-ink); }
.proofread-result {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: white;
}
.proofread-preview {
  margin: 0 0 8px;
  max-height: 108px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
.proofread-actions { display: flex; justify-content: flex-end; gap: 6px; }
.confirm { background: var(--sun); }
</style>
