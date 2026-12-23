import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { listRooms, readWorkspaceActivity } from './api.js'

const sortRooms = rooms => [...rooms].sort((a, b) =>
  (b.lastMessageId ?? 0) - (a.lastMessageId ?? 0) || b.chatroomId - a.chatroomId)

export const hasUnreadActivity = room => (room.activityId ?? 0) > (room.seenActivityId ?? 0)

// 내 워크스페이스 목록. 왼쪽 줄(AppShell)과 워크스페이스 화면이 같은 목록을 씁니다.
// 같은 알림에 두 곳이 동시에 다시 불러도 요청은 한 번만 나갑니다.
export const useRoomStore = defineStore('rooms', () => {
  const auth = useAuthStore()
  const rooms = ref([])
  const loaded = ref(false)
  const latestMessages = new Map()
  const activity = new Map()
  const reading = new Map()
  let pending = null
  let version = 0

  function load() {
    if (pending) return pending
    const token = auth.token
    const current = ++version
    pending = listRooms(token)
      .then(list => {
        if (current === version && token === auth.token) {
          rooms.value = sortRooms(list.map(room => {
            const latest = latestMessages.get(room.chatroomId)
            if (latest > (room.lastMessageId ?? 0)) return withActivity({ ...room, lastMessageId: latest })
            latestMessages.delete(room.chatroomId)
            return withActivity(room)
          }))
          loaded.value = true
        }
        return rooms.value
      })
      .finally(() => {
        if (current === version) pending = null
      })
    return pending
  }

  function add(room) {
    const latest = latestMessages.get(room.chatroomId)
    const entry = latest > (room.lastMessageId ?? 0) ? { ...room, lastMessageId: latest } : room
    rooms.value = sortRooms([withActivity(entry), ...rooms.value.filter(item => item.chatroomId !== room.chatroomId)])
  }

  function recordMessage(chatroomId, messageId) {
    const room = rooms.value.find(item => item.chatroomId === chatroomId)
    if (messageId <= Math.max(room?.lastMessageId ?? 0, latestMessages.get(chatroomId) ?? 0)) return
    latestMessages.set(chatroomId, messageId)
    if (room) add(room)
  }

  function withActivity(room) {
    const known = activity.get(room.chatroomId)
    if (!known) return room
    return { ...room,
      activityId: Math.max(room.activityId ?? 0, known.activityId),
      seenActivityId: Math.max(room.seenActivityId ?? 0, known.seenActivityId),
    }
  }

  function recordActivity({ chatroomId, activityId, seenActivityId }) {
    const known = activity.get(chatroomId)
    activity.set(chatroomId, {
      activityId: Math.max(known?.activityId ?? 0, activityId ?? 0),
      seenActivityId: Math.max(known?.seenActivityId ?? 0, seenActivityId ?? 0),
    })
    rooms.value = rooms.value.map(room => room.chatroomId === chatroomId ? withActivity(room) : room)
  }

  async function markActivitySeen(roomId) {
    const room = rooms.value.find(item => item.chatroomId === roomId)
    if (!room || !hasUnreadActivity(room) || (reading.get(roomId) ?? 0) >= room.activityId) return
    const token = auth.token
    const { activityId } = room
    reading.set(roomId, activityId)
    try {
      const result = await readWorkspaceActivity(token, roomId, activityId)
      if (token === auth.token && rooms.value.some(item => item.chatroomId === roomId)) {
        recordActivity({ chatroomId: roomId, seenActivityId: result.seenActivityId })
      }
    } finally {
      if (token === auth.token && reading.get(roomId) === activityId) reading.delete(roomId)
    }
  }

  function remove(roomId) {
    // 나가기나 삭제가 완료되기 전 요청한 목록이 방을 다시 표시하지 않게 합니다.
    version++
    pending = null
    latestMessages.delete(roomId)
    activity.delete(roomId)
    reading.delete(roomId)
    rooms.value = rooms.value.filter(item => item.chatroomId !== roomId)
  }

  function reset() {
    version++
    pending = null
    latestMessages.clear()
    activity.clear()
    reading.clear()
    rooms.value = []
    loaded.value = false
  }

  watch(() => auth.token, reset, { flush: 'sync' })

  return { rooms, loaded, load, add, remove, reset, recordMessage, recordActivity, markActivitySeen }
})
