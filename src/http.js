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
async function send(path, { method, body, token, accept, signal, headers: extra, credentials = 'include' }) {
  const headers = { ...extra }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  if (accept) headers.Accept = accept

  try {
    return await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials,
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw networkError()
  }
}

const networkError = () => new ApiError(0, 'NETWORK_ERROR', '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
const responseError = (res, data) =>
  new ApiError(res.status, data?.code ?? 'UNKNOWN_ERROR', data?.message ?? '잠시 후 다시 시도해 주세요.')

// headers와 credentials는 로그인과 다른 신분으로 부르는 에이전트 전용 API(agent/api.js)가 씁니다.
export async function request(path, { method = 'GET', body, token, headers, credentials, signal } = {}) {
  const res = await send(path, { method, body, token, headers, credentials, signal })
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) throw responseError(res, data)
  return data
}

// SSE 응답을 받는 대로 { event, data }로 하나씩 넘깁니다. EventSource는 Authorization 헤더와 POST를 쓸 수 없어 fetch로 읽습니다.
// 시작 전 실패(JSON 오류)와 스트림 중간의 error 이벤트를 모두 ApiError로 던집니다. signal로 취소하면 AbortError가 납니다.
export async function* streamRequest(path, { method = 'POST', body, token, signal } = {}) {
  const res = await send(path, { method, body, token, signal, accept: 'text/event-stream, application/json' })
  if (!res.ok) throw responseError(res, await res.json().catch(() => null))
  if (!res.body || !res.headers.get('content-type')?.includes('text/event-stream')) throw responseError(res, null)
  try {
    for await (const { event, data } of readSse(res.body)) {
      const value = JSON.parse(data)
      if (event === 'error') throw responseError(res, value)
      yield { event, data: value }
    }
  } catch (error) {
    if (error instanceof ApiError || signal?.aborted) throw error
    if (error instanceof SyntaxError) throw responseError(res, null)
    throw networkError()
  }
}

// 바이트 조각이 글자나 줄 중간에서 끊겨도 빈 줄로 끝난 묶음만 내보냅니다. 끝나지 않은 마지막 묶음은 버립니다.
export async function* readSse(body) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  let event = ''
  let data = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      const lines = (rest + decoder.decode(value, { stream: true })).split('\n')
      rest = lines.pop()
      for (const raw of lines) {
        const line = raw.replace(/\r$/, '')
        if (line === '') {
          if (data.length) yield { event: event || 'message', data: data.join('\n') }
          event = ''
          data = []
        } else if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
    }
  } finally {
    // 중간에 그만 읽으면 서버에도 연결을 끊었다고 알린다.
    await reader.cancel().catch(() => {})
  }
}
