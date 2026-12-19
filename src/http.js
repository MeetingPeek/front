// 서버 호출 공통 모듈. 성공은 데이터 그대로, 실패는 {code, message} 형식(12.17 API 공통 규칙)입니다.
// 로컬에서는 Vite가 API를 전달합니다. 배포 기본값은 프론트와 같은 출처입니다.
const env = import.meta.env
const BASE = (env ? (env.DEV ? '' : env.VITE_API_BASE_URL ?? '') : 'http://localhost:8080')
  .replace(/\/+$/, '')

export const apiUrl = path => BASE + path

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

// token이 있으면 Authorization: Bearer로 붙입니다.
// 구글 가입 세션은 HttpOnly 쿠키라서 모든 요청에 credentials: 'include'를 둡니다.
export async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
  }

  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new ApiError(res.status, data?.code ?? 'UNKNOWN_ERROR', data?.message ?? '잠시 후 다시 시도해 주세요.')
  }
  return data
}
