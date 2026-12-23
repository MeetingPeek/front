// 회의별 AI 에이전트 목록. 회의 화면(MeetingBoard)이 열고 닫으며, 헤더와 에이전트 창이 같이 읽는다.
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { useNotificationStore } from '../app/notifications.js'
import * as api from './api.js'
import { josa, shortAgentName } from './agents.js'

const isPending = agent => agent.status === 'PENDING'
const isJoined = agent => !isPending(agent) && !!agent.joinedAt && !['LEFT', 'REMOVED', 'EXPIRED'].includes(agent.status)

export const useMeetingAgents = meetingId => defineStore('agents:meeting:' + meetingId, () => {
  const auth = useAuthStore()
  const notification = useNotificationStore()
  const items = ref([])
  const available = ref(false) // 목록을 한 번이라도 받았는지. 에이전트 API가 없는 서버에서는 입구를 숨긴다
  let request = 0
  let loading = false
  let stopTopic = null
  let running = false

  const mine = agent => agent.ownerUserId === auth.user?.userId
  const joined = computed(() => items.value.filter(isJoined))
  // 내가 부른 에이전트를 먼저. 다른 사람이 부르는 중인 에이전트는 들어온 뒤에만 보인다.
  const visible = computed(() => items.value.filter(a => isJoined(a) || (isPending(a) && mine(a)))
    .sort((a, b) => mine(b) - mine(a)))
  const find = inviteId => visible.value.find(a => a.inviteId === inviteId)
  const waiting = inviteId => items.value.some(a => a.inviteId === inviteId && isPending(a))
  const invited = service => visible.value.some(a => mine(a) && a.serviceName === service)

  const announce = agent => notification.showToast(`${josa(shortAgentName(agent), '이', '가')} 들어왔어요`)

  async function load() {
    const id = ++request
    loading = true
    try {
      const page = await api.listAgents(auth.token, meetingId)
      if (id !== request) return
      const before = new Map(items.value.map(a => [a.inviteId, a]))
      // 토큰은 만들 때만 받으므로, 초대장을 다시 볼 수 있게 이 탭에서 받은 값을 이어 둔다.
      items.value = page.items.map(a => ({ ...before.get(a.inviteId), ...a }))
      available.value = true
      // 연결이 끊긴 사이에 들어온 내 에이전트도 알린다.
      for (const a of joined.value) if (before.has(a.inviteId) && isPending(before.get(a.inviteId))) announce(a)
    } finally {
      if (id === request) loading = false
    }
  }

  // 들어오지 않은 채 끝난 초대는 서버가 알리지 않는다(back docs/agent-participation.md). 기한이 지나면 목록을 다시 받는다.
  let expiryTimer
  function scheduleExpiry() {
    clearTimeout(expiryTimer)
    const deadlines = items.value.filter(isPending)
      .map(a => Math.min(...[a.claimExpiresAt, a.expiresAt].filter(Boolean).map(at => Date.parse(at))))
      .filter(Number.isFinite)
    if (!running || !deadlines.length) return
    const left = Math.min(...deadlines) - Date.now()
    // 이 컴퓨터의 시계가 빠르거나 목록을 못 받았으면 10초 뒤에 다시 묻는다.
    expiryTimer = setTimeout(() => void load().catch(() => {}).finally(scheduleExpiry), left > 0 ? left + 1000 : 10000)
  }
  watch(items, scheduleExpiry, { flush: 'sync' })

  // 목록을 받는 동안 바뀐 것은 옛 응답에 덮이지 않게 다시 받는다.
  const changed = () => { if (loading) void load().catch(() => {}) }

  function put(agent) {
    const old = items.value.find(a => a.inviteId === agent.inviteId)
    items.value = old ? items.value.map(a => (a === old ? { ...a, ...agent } : a)) : [...items.value, agent]
    changed()
  }

  function drop(inviteId) {
    items.value = items.value.filter(a => a.inviteId !== inviteId)
    changed()
  }

  function handle(event) {
    if (event.type === 'AGENT_LEFT') return drop(event.inviteId)
    if (event.type !== 'AGENT_JOINED') return
    const isNew = !joined.value.some(a => a.inviteId === event.agent.inviteId)
    put({ ...event.agent, status: 'JOINED' })
    if (isNew) announce(event.agent)
  }

  // 목록을 받을 수 있는 서버에서만 토픽을 구독한다. 모르는 토픽을 구독하면 서버가 알림 연결을 통째로 끊는다.
  async function start() {
    running = true
    await load()
    if (!running || stopTopic) return
    stopTopic = notification.watchTopic(api.agentTopic(meetingId), handle, () => void load().catch(() => {}))
  }

  async function invite(form) {
    const created = await api.inviteAgent(auth.token, meetingId, form)
    if (running) put(created)
    return created
  }

  // 앞의 초대장은 서버가 폐기하고 웹 링크로 쓸 새 초대장을 준다.
  async function switchToBrowser(inviteId) {
    const next = await api.switchToBrowser(auth.token, meetingId, inviteId)
    if (next.inviteId !== inviteId) drop(inviteId)
    if (running) put(next)
    return next
  }

  async function remove(inviteId) {
    try {
      await api.removeAgent(auth.token, meetingId, inviteId)
    } catch (error) {
      if (![404, 409].includes(error.status)) throw error // 이미 나갔거나 끝난 초대면 목록만 맞춘다
    }
    drop(inviteId)
  }

  function reset() {
    running = false
    request++
    loading = false
    stopTopic?.()
    stopTopic = null
    items.value = []
    available.value = false
  }

  return { items, available, joined, visible, find, waiting, invited, load, handle, start, invite, switchToBrowser, remove, reset }
})()
