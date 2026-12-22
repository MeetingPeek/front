// 캐치업 요약 상태 (F-020). 범위마다 결과를 보관해 근거를 보고 돌아와도 AI를 다시 부르지 않는다.
import { computed, reactive, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from '../auth/store.js'
import { ApiError } from '../http.js'
import { useMeetingReplay } from '../replay/meetingReplay.js'
import { streamCatchUp } from './api.js'
import { usePeek } from './store.js'

export const CATEGORIES = [
  { id: 'DECISION', title: '정해진 것' },
  { id: 'CHANGE', title: '바뀐 것' },
  { id: 'OPEN', title: '아직 논의 중' },
  { id: 'DISCUSSION', title: '나눈 이야기' },
]

// 분류 순서대로 묶고 빈 분류는 뺀다. 모르는 분류는 나눈 이야기로 둔다.
export function groupItems(items) {
  const known = new Set(CATEGORIES.map(c => c.id))
  return CATEGORIES.map(c => ({
    ...c, items: items.filter(item => (known.has(item.category) ? item.category : 'DISCUSSION') === c.id),
  })).filter(group => group.items.length)
}

export function catchUpError(error) {
  if (error?.code === 'AI_TIMEOUT') return '요약이 너무 오래 걸려 멈췄어요. 다시 시도해 주세요.'
  if (error?.status === 403) return '이 회의를 요약할 권한이 없어요.'
  if (error?.code === 'NETWORK_ERROR') return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  return '회의 내용은 그대로 있어요. 잠시 후 다시 시도해 주세요.'
}

const blank = () => ({ status: 'idle', headline: '', items: [], error: '', untilSeq: 0 })

export const useCatchUp = meetingId => defineStore('peek:catch-up:' + meetingId, () => {
  const auth = useAuthStore()
  const replay = useMeetingReplay(meetingId)
  const peek = usePeek(meetingId)
  const range = ref('seen') // seen: 마지막으로 본 뒤, all: 처음부터
  const results = reactive({ seen: blank(), all: blank() }) // status: idle | loading | done | error
  let controller = null

  const result = computed(() => results[range.value])
  const groups = computed(() => groupItems(result.value.items))
  // 요약한 뒤에 회의가 더 진행됐는지
  const stale = computed(() => result.value.status === 'done' && result.value.untilSeq > 0 && replay.total > result.value.untilSeq)

  function cancel() {
    controller?.abort()
    controller = null
    for (const r of Object.values(results)) if (r.status === 'loading') Object.assign(r, blank())
  }

  // 회의 기록을 아직 받는 중이면 기다린다. 못 본 개수와 근거 시각에 필요하다.
  async function ready() {
    if (replay.loaded) return
    if (!replay.loading) await replay.load()
    else {
      await new Promise(resolve => {
        const stop = watch(() => replay.loading, on => {
          if (on) return
          stop()
          resolve()
        }, { flush: 'sync' })
      })
    }
    if (!replay.loaded) throw replay.error ?? new ApiError(0, 'REPLAY_UNAVAILABLE', '')
  }

  async function run() {
    cancel()
    const target = results[range.value]
    const all = range.value === 'all'
    const current = controller = new AbortController()
    const again = target.untilSeq > 0
    Object.assign(target, blank(), { status: 'loading' })
    try {
      if (!all && !await peek.loadBase()) throw new ApiError(0, 'LAST_READ_UNAVAILABLE', '')
      if (current.signal.aborted) return
      await ready()
      if (current.signal.aborted) return
      // 새 내용이 없으면 AI를 부르지 않는다.
      if (all ? !replay.total : !again && !peek.missed.length) {
        target.status = 'done'
        return
      }
      let finished = false
      for await (const { event, data } of streamCatchUp(auth.token, meetingId, { afterSeq: all ? 0 : peek.base, signal: current.signal })) {
        if (current.signal.aborted) return
        if (event === 'headline') target.headline = data.headline ?? ''
        else if (event === 'item') target.items.push(data)
        else if (event === 'done') {
          target.untilSeq = data.untilSeq ?? 0
          finished = true
          break
        }
      }
      if (current.signal.aborted) return
      if (!finished) throw new ApiError(0, 'AI_UNAVAILABLE', '')
      target.status = 'done'
    } catch (error) {
      if (current.signal.aborted) return
      if (error?.status === 401) peek.expired = true
      Object.assign(target, { status: 'error', error: catchUpError(error) })
    } finally {
      if (controller === current) controller = null
    }
  }

  // 화면을 열거나 범위를 바꿀 때. 이미 받은 결과가 있으면 그대로 보여 준다.
  function show(next = range.value) {
    range.value = next
    if (result.value.status === 'idle') return run()
  }

  watch(() => peek.visit, () => {
    cancel()
    range.value = 'seen'
    Object.assign(results.seen, blank())
    Object.assign(results.all, blank())
  }, { flush: 'sync' })

  return { range, results, result, groups, stale, show, run }
})()
