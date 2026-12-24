import { reactive, ref, nextTick } from 'vue'
import { ApiError } from '../http.js'

// 서버 오류 코드별로 빨갛게 표시할 입력칸
const FIELDS_BY_CODE = {
  INVALID_CREDENTIALS: ['loginId', 'password'],
  LOGIN_ID_ALREADY_EXISTS: ['loginId'],
  LOGIN_ID_RESERVED: ['loginId'],
  NICKNAME_RESERVED: ['nickname'],
  GOOGLE_ALREADY_LINKED: ['loginId'],
  INVALID_CURRENT_PASSWORD: ['currentPassword'],
}
export const fieldsFor = code => FIELDS_BY_CODE[code] ?? []

// 프로토타입의 formError 동작: 메시지 한 줄, 잘못된 칸 표시, 첫 잘못된 칸(없으면 첫 칸)에 포커스
export function useAuthForm(names) {
  const values = reactive(Object.fromEntries(names.map(n => [n, ''])))
  const error = ref('')
  const errorCode = ref('')
  const invalid = ref([])
  const formEl = ref(null)

  async function fail(message, fields = [], code = '') {
    error.value = message
    errorCode.value = code
    invalid.value = fields
    await nextTick()
    formEl.value?.querySelector(fields.length ? '[aria-invalid=true]' : 'input')?.focus()
  }

  function blanks() {
    return names.filter(n => !values[n].trim())
  }

  // validate가 [message, fields]를 돌려주면 그 오류를 보여 주고 멈춤
  async function submit(validate, send) {
    const problem = validate()
    if (problem) return fail(...problem)
    error.value = ''
    errorCode.value = ''
    invalid.value = []
    try {
      await send()
    } catch (e) {
      if (e instanceof ApiError) return fail(e.message, fieldsFor(e.code), e.code)
      return fail('잠시 후 다시 시도해 주세요.')
    }
  }

  const isInvalid = n => invalid.value.includes(n)
  return { values, error, errorCode, isInvalid, formEl, blanks, submit, fail }
}
