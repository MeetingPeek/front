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
      message.value = '다듬을 부분이 없어요.'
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
  reset()
}

function apply() {
  if (suggestion.value === null || props.blocked) return
  const corrected = suggestion.value
  dismiss()
  draft.value = corrected
}

function onEscape(event) {
  if (!loading.value && !message.value && suggestion.value === null) return
  event.preventDefault()
  event.stopPropagation()
  dismiss()
}
</script>

<template>
  <div class="proofread" @keydown.esc="onEscape">
    <button ref="button" type="button" class="proofread-trigger" aria-label="맞춤법 다듬기" title="맞춤법 다듬기"
      :aria-disabled="disabled" :aria-busy="loading" @click="check">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m4 20 1-4L15.5 5.5a2 2 0 0 1 2.8 2.8L7.8 18.8 4 20Zm9.5-12.5 2.8 2.8M19 13v6m-3-3h6M6 3v4M4 5h4" />
      </svg>
    </button>
    <div v-if="loading || message || suggestion !== null" class="proofread-feedback">
      <p v-if="loading || message" class="proofread-message" :class="{ failed }" role="status">
        {{ loading ? '글을 다듬는 중…' : message }}
      </p>
      <template v-if="suggestion !== null">
        <p class="proofread-caption" role="status">다듬기 제안</p>
        <p class="proofread-preview" aria-label="다듬기 제안" tabindex="0">{{ suggestion }}</p>
        <div class="proofread-actions">
          <button type="button" class="proofread-button" @click="dismiss">그대로</button>
          <button type="button" class="proofread-button confirm" @click="apply">바꾸기</button>
        </div>
      </template>
      <button v-else-if="message" type="button" class="proofread-button proofread-dismiss" @click="dismiss">닫기</button>
    </div>
  </div>
</template>

<style scoped>
.proofread {
  display: grid;
  flex: none;
  justify-items: start;
  color: var(--ink);
  font: 600 13px/1.4 var(--font);
}
.proofread .proofread-trigger {
  display: grid;
  place-items: center;
  inline-size: 36px;
  block-size: 36px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: var(--muted);
  background: var(--subtle);
  cursor: pointer;
}
.proofread .proofread-trigger:hover:not([aria-disabled="true"]) { background: var(--hover); color: var(--ink); }
.proofread .proofread-trigger[aria-disabled="true"] { opacity: .55; cursor: default; }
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
.proofread :is(button, .proofread-preview):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.proofread-message, .proofread-caption { margin: 0; color: var(--muted); overflow-wrap: anywhere; }
.proofread-message.failed { color: var(--danger-ink); }
.proofread-feedback {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--ink);
  border-radius: 12px;
  background: var(--paper);
  box-shadow: 2px 2px var(--ink);
}
.proofread-preview {
  margin: 4px 0 8px;
  max-height: 108px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
.proofread-actions { display: flex; justify-content: flex-end; gap: 6px; }
.proofread-dismiss { margin-top: 6px; }
.confirm { background: var(--sun); }
</style>
