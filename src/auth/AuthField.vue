<script setup>
defineProps({
  name: String,
  label: String,
  type: { type: String, default: 'text' },
  autocomplete: String,
  placeholder: { type: String, default: '' },
  invalid: Boolean,
})
const model = defineModel({ type: String })
</script>

<template>
  <label class="field">{{ label }}
    <input v-model="model" :name="name" :type="type" :autocomplete="autocomplete"
      :placeholder="placeholder" :aria-invalid="invalid ? 'true' : undefined">
  </label>
</template>
