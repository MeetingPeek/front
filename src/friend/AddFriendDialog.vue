<script setup>
// 친구 추가 창. 프로토타입은 아이디로 찾은 뒤 요청을 보냈지만, 친구 API에는 찾기가 없어서
// 아이디를 넣고 바로 요청을 보냅니다. 결과(성공 또는 오류)는 입력칸 아래에 보여 줍니다.
import { nextTick, ref } from 'vue'
import { useAuthStore } from '../auth/store.js'
import { useFriendStore } from './store.js'
import { sendErrorMessage } from './messages.js'

const emit = defineEmits(['sent', 'expired'])
const auth = useAuthStore()
const friend = useFriendStore()

const dialog = ref(null)
const input = ref(null)
const loginId = ref('')
const error = ref('')
const busy = ref(false)

async function open() {
  loginId.value = ''
  error.value = ''
  dialog.value.showModal()
  await nextTick()
  input.value.focus()
}

async function submit() {
  const id = loginId.value.trim()
  if (!id || busy.value) return
  error.value = ''
  if (id === auth.user.loginId) {
    error.value = sendErrorMessage(null, id, auth.user.loginId)
    return input.value.focus()
  }
  busy.value = true
  try {
    await friend.send(id)
    dialog.value.close()
    emit('sent', id)
  } catch (e) {
    if (e.status === 401) {
      dialog.value.close()
      return emit('expired')
    }
    error.value = sendErrorMessage(e, id, auth.user.loginId)
    input.value.focus()
  } finally {
    busy.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="app-dialog" aria-labelledby="add-friend-title">
    <div class="row">
      <h3 id="add-friend-title">친구 추가</h3>
      <button type="button" aria-label="닫기" title="닫기" @click="dialog.close()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
      </button>
    </div>
    <form @submit.prevent="submit">
      <input
        ref="input"
        v-model="loginId"
        aria-label="친구 아이디"
        placeholder="친구 아이디"
        autocomplete="off"
        maxlength="64"
        required
        :aria-invalid="!!error"
        aria-describedby="add-friend-result"
      >
      <button class="primary" :disabled="busy">친구 요청</button>
    </form>
    <div id="add-friend-result" class="find-result" role="status"><p v-if="error">{{ error }}</p></div>
  </dialog>
</template>
