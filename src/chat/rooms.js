import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { listRooms } from './api.js'

// 내 워크스페이스 목록. 왼쪽 줄(AppShell)과 워크스페이스 화면이 같은 목록을 씁니다.
// 같은 알림에 두 곳이 동시에 다시 불러도 요청은 한 번만 나갑니다.
export const useRoomStore = defineStore('rooms', () => {
  const auth = useAuthStore()
  const rooms = ref([])
  const loaded = ref(false)
  let pending = null
  let version = 0

  function load() {
    if (pending) return pending
    const token = auth.token
    const current = ++version
    pending = listRooms(token)
      .then(list => {
        if (current === version && token === auth.token) {
          rooms.value = list
          loaded.value = true
        }
        return rooms.value
      })
      .finally(() => {
        if (current === version) pending = null
      })
    return pending
  }

  // 방금 만든 워크스페이스를 목록 맨 앞에 넣습니다.
  function add(room) {
    rooms.value = [room, ...rooms.value.filter(item => item.chatroomId !== room.chatroomId)]
  }

  function remove(roomId) {
    // 나가기나 삭제가 완료되기 전 요청한 목록이 방을 다시 표시하지 않게 합니다.
    version++
    pending = null
    rooms.value = rooms.value.filter(item => item.chatroomId !== roomId)
  }

  function reset() {
    version++
    pending = null
    rooms.value = []
    loaded.value = false
  }

  return { rooms, loaded, load, add, remove, reset }
})
