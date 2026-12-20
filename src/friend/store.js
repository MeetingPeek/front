import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import * as api from './api.js'
import { STALE_CODES } from './messages.js'

// 친구 목록과 받은 요청. 헤더의 요청 개수 배지와 친구 화면이 같이 씁니다.
// 서버가 원본이라, 바꾸는 요청 뒤에는 목록을 다시 불러와 서버와 맞춥니다.
export const useFriendStore = defineStore('friend', () => {
  const auth = useAuthStore()
  const friends = ref([])
  const received = ref([])
  const loaded = ref(false)
  const loading = ref(false)

  const requestCount = computed(() => received.value.length)

  async function load() {
    loading.value = true
    try {
      const [f, r] = await Promise.all([api.friends(auth.token), api.receivedRequests(auth.token)])
      friends.value = f
      received.value = r
      loaded.value = true
    } finally {
      loading.value = false
    }
  }

  async function send(loginId) {
    return api.sendRequest(auth.token, loginId)
  }

  // 수락이나 거절 뒤에는 두 목록을 다시 불러옵니다. 수락하면 친구 목록에도 바로 보여야 해서입니다.
  // 이미 처리된 요청이면 화면이 서버보다 뒤처진 것이라, 다시 불러온 뒤 오류를 그대로 알립니다.
  async function respond(requesterUserId, accept) {
    try {
      const result = await api.respond(auth.token, requesterUserId, accept)
      await load()
      return result
    } catch (e) {
      if (STALE_CODES.includes(e.code)) await load().catch(() => {})
      throw e
    }
  }

  function reset() {
    friends.value = []
    received.value = []
    loaded.value = false
  }

  // 로그아웃이나 다른 계정 로그인으로 토큰이 바뀌면 이전 사용자의 목록을 지웁니다.
  // 워크스페이스 화면처럼 이 스토어를 모르는 곳에서 로그아웃해도 남지 않게 합니다.
  watch(() => auth.token, reset)

  return { friends, received, loaded, loading, requestCount, load, send, respond, reset }
})

// 친구 이름 검색. 닉네임과 아이디 둘 다에서 찾고, 대소문자는 가리지 않습니다.
export function matchFriends(list, query) {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter(f => f.nickname.toLowerCase().includes(q) || f.loginId.toLowerCase().includes(q))
}
