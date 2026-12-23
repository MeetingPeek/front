import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { displayNickname } from '../app/nickname.js'
import { useAuthStore } from '../auth/store.js'
import { getMeetingSummary } from './api.js'
import { usePeek } from './store.js'
import { catchUpError } from './catchUp.js'

export const useMeetingSummary = meetingId => defineStore('peek:summary:' + meetingId, () => {
  const auth = useAuthStore()
  const peek = usePeek(meetingId)
  const result = ref(null)
  const drafts = ref(null)
  const loading = ref(false)
  const error = ref('')

  watch(() => peek.visit, () => {
    result.value = null
    drafts.value = null
    loading.value = false
    error.value = ''
  }, { flush: 'sync' })

  async function run() {
    if (loading.value) return
    const visit = peek.visit
    loading.value = true
    error.value = ''
    try {
      const answer = await getMeetingSummary(auth.token, meetingId)
      if (visit !== peek.visit) return
      const editable = () => ({
        decisions: answer.decisions.map(item => ({ ...item, selected: true })),
        issues: answer.issues.map(item => ({ ...item, selected: true })),
      })
      drafts.value = { decisions: editable(), minutes: editable() }
      result.value = answer
    } catch (failure) {
      if (visit !== peek.visit) return
      if (failure.status === 401) peek.expired = true
      error.value = catchUpError(failure)
    } finally {
      if (visit === peek.visit) loading.value = false
    }
  }

  // 화면을 다시 열거나 근거를 보고 돌아올 때 작성 중인 초안을 그대로 보여 준다.
  function show() {
    if (!result.value && !error.value) return run()
  }

  function prepareMinutes() {
    const { decisions, issues } = drafts.value.decisions
    drafts.value.minutes = {
      decisions: decisions.map(item => ({ ...item })),
      issues: issues.map(item => ({ ...item })),
    }
    peek.show('minutes')
  }

  return { result, drafts, loading, error, show, run, prepareMinutes }
})()

export const taskSummary = task => (task.assignee?.name == null ? '담당 미정' : displayNickname(task.assignee.name)) + ' · ' + task.summary.trim()

export function summaryText(result, minutes) {
  const rows = (title, items, format = item => item.summary.trim()) => {
    const lines = items.filter(item => item.selected !== false && item.summary.trim())
      .map(item => '- ' + format(item))
    return lines.length ? [title, ...lines].join('\n') : ''
  }
  const notes = [
    rows('결정 사항', result.decisions),
    rows('미해결 이슈', result.issues),
  ]
  const tasks = rows('할 일', result.tasks ?? [], taskSummary)
  if (minutes && !result.conclusion?.summary && !notes.some(Boolean) && !tasks) return ''
  const sections = minutes ? [
    result.conclusion?.summary,
    result.participants?.length ? '기록에 참여한 사람\n' + result.participants.map(person => displayNickname(person.name)).join(', ') : '',
    ...notes,
    tasks,
  ] : notes
  if (!sections.some(Boolean)) return ''
  return [minutes ? '30초 회의록' : '결정과 미해결 이슈', ...sections.filter(Boolean)].join('\n\n')
}
