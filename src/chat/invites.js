import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import * as api from './api.js'

// 워크스페이스 직접 초대. 받은 초대 목록은 친구 화면과 헤더 배지가 같이 쓰고,
// 보낸 초대는 멤버 초대 창에서 친구별 상태(대기 중)를 보여 주는 데 씁니다.
// 대기 중 표시는 방별 대기 초대 조회(GET /{chatroomId}/invites/pending)가 원본이고,
// 그 사이에 이 탭에서 보낸 초대와 INVITE_PENDING 응답, 실시간 알림(MEMBER_JOINED, INVITE_REJECTED)으로 맞춥니다.
export const useInviteStore = defineStore('invite', () => {
  const auth = useAuthStore()
  const received = ref([])
  const loaded = ref(false)
  // `${chatroomId}:${userId}` -> expiresAt(ms). 만료 시각이 지나면 다시 초대할 수 있습니다.
  const sent = ref({})

  const count = computed(() => received.value.length)

  async function load() {
    received.value = await api.receivedInvites(auth.token)
    loaded.value = true
  }

  const key = (roomId, userId) => roomId + ':' + userId

  function isPending(roomId, userId, now = Date.now()) {
    const until = sent.value[key(roomId, userId)]
    return until !== undefined && until > now
  }

  function markPending(roomId, userId, expiresAt) {
    // INVITE_PENDING 응답에는 만료 시각이 없어서 기본 유효 기간(24시간)만큼 대기 중으로 둡니다.
    const until = expiresAt ? Date.parse(expiresAt) : Date.now() + 24 * 60 * 60 * 1000
    sent.value = { ...sent.value, [key(roomId, userId)]: until }
  }

  // 서버 목록으로 이 방의 대기 중 표시를 통째로 바꿉니다. 다른 멤버가 보낸 초대도 여기서 보입니다.
  async function loadPending(roomId) {
    const list = await api.pendingInvites(auth.token, roomId)
    const next = Object.fromEntries(Object.entries(sent.value).filter(([k]) => !k.startsWith(roomId + ':')))
    for (const item of list) next[key(roomId, item.receiverUserId)] = Date.parse(item.expiresAt)
    sent.value = next
  }

  function clearPending(roomId, userId) {
    const next = { ...sent.value }
    delete next[key(roomId, userId)]
    sent.value = next
  }

  // 친구를 초대합니다. 이미 대기 중이라는 오류도 화면에는 '대기 중'으로 남기고 오류는 그대로 넘깁니다.
  async function invite(roomId, userId) {
    try {
      const result = await api.inviteUser(auth.token, roomId, userId)
      markPending(roomId, userId, result.expiresAt)
      return result
    } catch (e) {
      if (e.code === 'INVITE_PENDING') markPending(roomId, userId)
      throw e
    }
  }

  // 수락이나 거절 뒤에는 받은 목록을 다시 불러옵니다. 만료나 이미 처리된 초대여도 목록을 맞춘 뒤 오류를 알립니다.
  async function respond(invite, accept) {
    try {
      const result = await api.respondInvite(auth.token, invite.inviteToken, accept)
      await load().catch(() => {})
      return result
    } catch (e) {
      if (STALE_INVITE_CODES.includes(e.code)) await load().catch(() => {})
      throw e
    }
  }

  function reset() {
    received.value = []
    loaded.value = false
    sent.value = {}
  }

  watch(() => auth.token, reset)

  return { received, loaded, sent, count, load, loadPending, isPending, markPending, clearPending, invite, respond, reset }
})

// 목록을 다시 불러와야 화면이 서버와 맞는 오류들
export const STALE_INVITE_CODES = ['INVITE_NOT_FOUND', 'INVITE_EXPIRED', 'INVITE_ALREADY_USED', 'CHATROOM_NOT_FOUND']

const MESSAGES = {
  INVITE_NOT_FRIEND: '친구에게만 초대를 보낼 수 있어요.',
  CHATROOM_ALREADY_MEMBER: '이미 워크스페이스 멤버예요.',
  INVITE_PENDING: '이미 초대를 보내 두었어요.',
  CHAT_ACCESS_DENIED: '이 워크스페이스에 초대할 권한이 없어요.',
  CHATROOM_NOT_FOUND: '사라진 워크스페이스예요.',
  CHATROOM_FULL: '워크스페이스 정원(10명)이 다 찼어요.',
  INVITE_NOT_FOUND: '이미 사라진 초대예요.',
  INVITE_EXPIRED: '만료된 초대예요.',
  INVITE_ALREADY_USED: '이미 처리된 초대예요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
}

export function inviteMessage(error) {
  return MESSAGES[error?.code] ?? '잠시 후 다시 시도해 주세요.'
}

// 멤버 초대 창의 친구 한 명 상태: 멤버면 'member', 대기 중이면 'pending', 아니면 'available'
export function inviteState(friend, { roomId, memberIds, isPending }) {
  if (memberIds.has(friend.userId)) return 'member'
  if (isPending(roomId, friend.userId)) return 'pending'
  return 'available'
}
