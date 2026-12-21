// 회의별 접속자 목록. 캔버스(live.js)가 채우고 회의 헤더(MeetingBoard)가 읽는다.
import { ref } from 'vue'
import { defineStore } from 'pinia'

export const useMeetingParticipants = meetingId => defineStore('participants:meeting:' + meetingId, () => {
  const online = ref([]) // 접속한 사용자 ID
  const isOnline = id => online.value.includes(id)
  const set = ids => (online.value = ids)
  const reset = () => (online.value = [])
  return { online, isOnline, set, reset }
})()
