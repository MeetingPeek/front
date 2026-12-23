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
  const sent = ref([]) // 내가 보낸 대기 요청 [{ receiverUserId, createdAt }]
  const loaded = ref(false)
  const loading = ref(false)
  // 실시간 연결이 끊겨 접속 상태를 믿을 수 없는지. 다시 연결된 뒤 목록을 새로 받아야 풀립니다.
  const presenceStale = ref(false)
  let connectionLost = false
  let presenceBuffer = null // 목록을 불러오는 동안 받은 접속 변경
  let loadVersion = 0

  const requestCount = computed(() => received.value.length)

  async function load() {
    const token = auth.token
    const version = ++loadVersion
    loading.value = true
    presenceBuffer = []
    try {
      const [f, r, s] = await Promise.all([api.friends(token), api.receivedRequests(token), api.sentRequests(token)])
      if (version !== loadVersion || token !== auth.token) return
      friends.value = f
      // 응답이 만들어진 뒤에 바뀐 상태가 옛 목록에 덮이지 않게 다시 반영합니다.
      presenceBuffer.forEach(applyPresence)
      if (!connectionLost) presenceStale.value = false
      received.value = r
      sent.value = s
      loaded.value = true
    } finally {
      if (version === loadVersion) {
        loading.value = false
        presenceBuffer = null
      }
    }
  }

  function applyPresence({ userId, online, lastSeenAt }) {
    const friend = friends.value.find(item => item.userId === userId)
    if (friend) Object.assign(friend, { online, lastSeenAt: lastSeenAt ?? null })
  }

  // FRIEND_PRESENCE_CHANGED { userId, online, lastSeenAt }
  function presenceChanged(event) {
    presenceBuffer?.push(event)
    applyPresence(event)
  }

  function setConnected(connected) {
    connectionLost = !connected
    if (!connected) presenceStale.value = true
  }

  async function send(loginId) {
    return api.sendRequest(auth.token, loginId)
  }

  // 워크스페이스 멤버에게 바로 신청합니다. 이미 친구이거나 어느 쪽이든 신청한 상태(409)면 화면이 뒤처진 것이라 다시 불러옵니다.
  async function sendTo(userId) {
    const token = auth.token
    try {
      await api.sendRequestToUser(token, userId)
    } catch (e) {
      if (e.code === 'FRIEND_REQUEST_CONFLICT') await load().catch(() => {})
      throw e
    }
    if (token !== auth.token) return
    if (!sent.value.some(item => item.receiverUserId === userId)) {
      sent.value = [{ receiverUserId: userId, createdAt: new Date().toISOString() }, ...sent.value]
    }
  }

  // 멤버 옆에 보일 관계: 'me' | 'friend' | 'sent'(요청 보냄) | 'received'(요청 받음) | 'none'(친구 요청 버튼)
  function relationOf(userId) {
    if (userId === auth.user?.userId) return 'me'
    if (friends.value.some(item => item.userId === userId)) return 'friend'
    if (sent.value.some(item => item.receiverUserId === userId)) return 'sent'
    if (received.value.some(item => item.requesterUserId === userId)) return 'received'
    return 'none'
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

  async function remove(userId) {
    const token = auth.token
    try {
      await api.removeFriend(token, userId)
    } catch (e) {
      if (e.code !== 'FRIEND_NOT_FOUND') throw e
    }
    if (token !== auth.token) return
    friends.value = friends.value.filter(friend => friend.userId !== userId)
    // 삭제가 커밋되기 전에 시작한 조회가 이전 관계를 목록에 되살리지 않게 합니다.
    void load().catch(() => {})
  }

  function reset() {
    loadVersion++
    friends.value = []
    received.value = []
    sent.value = []
    loaded.value = false
    loading.value = false
    presenceStale.value = false
    connectionLost = false
    presenceBuffer = null
  }

  // 로그아웃이나 다른 계정 로그인으로 토큰이 바뀌면 이전 사용자의 목록을 지웁니다.
  // 워크스페이스 화면처럼 이 스토어를 모르는 곳에서 로그아웃해도 남지 않게 합니다.
  watch(() => auth.token, reset)

  return { friends, received, sent, loaded, loading, requestCount, presenceStale, load, send, sendTo, relationOf, respond, remove, presenceChanged, setConnected, reset }
})

// 친구 이름 검색. 닉네임과 아이디 둘 다에서 찾고, 대소문자는 가리지 않습니다.
export function matchFriends(list, query) {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter(f => f.nickname.toLowerCase().includes(q) || f.loginId.toLowerCase().includes(q))
}
