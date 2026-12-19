<script setup>
defineProps({ label: { type: String, default: '구글로 계속하기' } })
</script>

<template>
  <button type="button" class="outline google" :title="label"><b>G</b>{{ label }}</button>
</template>
