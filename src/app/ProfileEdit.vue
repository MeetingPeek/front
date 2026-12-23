<script setup>
// 내 프로필 창 안의 닉네임·비밀번호 변경 폼 (S6-2). 창을 열고 닫는 일은 AppShell이 합니다.
import { nextTick, onMounted } from 'vue'
import { useAuthStore } from '../auth/store.js'
import { useAuthForm } from '../auth/form.js'
import { hasVisibleText } from './nickname.js'
import { checkPassword, cleanPassword, nicknameProblem, passwordChangeProblem } from '../auth/rules.js'
import AuthField from '../auth/AuthField.vue'

const props = defineProps({ kind: { type: String, required: true } }) // 'nickname' | 'password'
const emit = defineEmits(['cancel', 'saved', 'expired'])
const auth = useAuthStore()
const isNickname = props.kind === 'nickname'
const { values, error, isInvalid, formEl, submit } =
  useAuthForm(isNickname ? ['nickname'] : ['currentPassword', 'newPassword', 'confirmPassword'])
// 보이지 않는 닉네임이면 빈칸에서 시작합니다.
if (isNickname && hasVisibleText(auth.user.nickname)) values.nickname = auth.user.nickname

const problem = () => {
  if (!isNickname) return passwordChangeProblem(values)
  if (values.nickname.trim() === auth.user.nickname) return ['지금 쓰는 닉네임과 같아요.', ['nickname']]
  return nicknameProblem(values.nickname)
}

function onSubmit() {
  if (auth.busy) return
  return submit(problem, async () => {
    try {
      if (isNickname) await auth.rename(values.nickname)
      else await auth.changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword })
    } catch (e) {
      if (e.status === 401) return emit('expired')
      throw e
    }
    emit('saved', isNickname ? '닉네임을 바꿨어요' : '비밀번호를 바꿨어요')
  })
}

onMounted(async () => {
  await nextTick()
  const first = formEl.value?.querySelector('input')
  first?.focus()
  if (isNickname) first?.select()
})
</script>

<template>
  <form ref="formEl" class="profile-form" novalidate :aria-label="isNickname ? '닉네임 변경' : '비밀번호 변경'" @submit.prevent="onSubmit">
    <AuthField v-if="isNickname" v-model="values.nickname" name="nickname" label="새 닉네임" autocomplete="nickname"
      placeholder="팀원에게 보이는 이름" :invalid="isInvalid('nickname')" />
    <template v-else>
      <AuthField v-model="values.currentPassword" name="currentPassword" label="현재 비밀번호" type="password"
        autocomplete="current-password" :clean="checkPassword" :invalid="isInvalid('currentPassword')" />
      <AuthField v-model="values.newPassword" name="newPassword" label="새 비밀번호" type="password"
        autocomplete="new-password" placeholder="영문, 숫자, 특수문자 8~72자" :clean="cleanPassword" :invalid="isInvalid('newPassword')" />
      <AuthField v-model="values.confirmPassword" name="confirmPassword" label="새 비밀번호 확인" type="password"
        autocomplete="new-password" placeholder="한 번 더 입력해 주세요" :clean="cleanPassword" :invalid="isInvalid('confirmPassword')" />
    </template>
    <p class="edit-error" role="alert">{{ error }}</p>
    <div class="edit-actions">
      <button type="button" class="outline" :disabled="auth.busy" @click="emit('cancel')">취소</button>
      <button class="primary" :disabled="auth.busy">{{ auth.busy ? '바꾸는 중…' : '변경하기' }}</button>
    </div>
  </form>
</template>

<style scoped>
/* 친구 추가 창의 한 줄짜리 폼 모양(app.css .app-dialog form) 대신 세로 폼을 씁니다. */
.app-dialog .profile-form,.app-dialog .profile-form:has([aria-invalid=true]){display:grid;gap:var(--s3);margin:0;padding:0;border:0;background:none}
.profile-form :deep(.field),.profile-form :deep(.field label){display:grid;gap:var(--s1)}
.profile-form :deep(.field){font-size:13px;font-weight:700;color:var(--muted)}
.app-dialog .profile-form :deep(.field input){width:100%;padding:10px var(--s3);border:1px solid var(--line-strong);border-radius:var(--r-button);background:white;color:var(--ink);font-size:15px;font-weight:500}
.app-dialog .profile-form :deep(.field input:focus){border-color:var(--ink)}
.app-dialog .profile-form :deep(.field input[aria-invalid=true]){border-color:var(--danger);background:var(--danger-bg)}
.profile-form :deep(.field input::placeholder){color:#a3abb7}
.app-dialog .profile-form :deep(.field-hint){margin:0;font-size:12px;font-weight:600;color:var(--ink)}
.profile-form :deep(.field-hint:empty),.app-dialog .edit-error:empty{display:none}
.app-dialog .edit-error{margin:0;font-size:13px;font-weight:600;color:var(--danger-ink)}
.edit-actions{display:flex;justify-content:flex-end;gap:var(--s2)}
.app-dialog .edit-actions .outline{margin:0}
.app-dialog .profile-form .edit-actions .primary{min-height:var(--btn-h);padding:var(--btn-pad)}
</style>
