// 캔버스 전체화면. 회의 화면은 캔버스와 회의 채팅을 함께 담은 상자([data-fullscreen-root])를, 그 밖에는 캔버스만 화면에 꽉 채운다.
// 브라우저 전체화면(Fullscreen API)을 먼저 쓰고, 막혀 있으면(iframe, 지원 안 함) 창 안에서 꽉 채운다.
// 회의 채팅(ChatPanel)도 이 상태를 보고 떠 있는 패널로 바뀌므로 화면 하나에 하나만 둔다.
import { ref } from 'vue'

export const fullscreen = ref(false)
// 창 안에서만 꽉 채운 경우(브라우저 전체화면이 아님). Esc를 직접 받아 끝낸다.
let inWindow = false

export async function enterFullscreen(el) {
  if (fullscreen.value) return
  fullscreen.value = true
  try {
    await el.requestFullscreen({ navigationUI: 'hide' })
    inWindow = false
  } catch {
    inWindow = true
  }
}

export async function exitFullscreen(doc = globalThis.document) {
  if (!fullscreen.value) return
  fullscreen.value = false
  if (inWindow) {
    inWindow = false
    return
  }
  if (doc?.fullscreenElement) await doc.exitFullscreen().catch(() => {})
}

// 브라우저가 전체화면을 끝내면(Esc, F11, 탭 전환) 상태를 맞춘다.
export function syncFullscreen(doc = globalThis.document) {
  if (fullscreen.value && !inWindow && !doc?.fullscreenElement) fullscreen.value = false
}

// 떠 있는 채팅 패널 높이: 최소 높이와 화면이 허락하는 최대 높이 사이로 자른다.
export const CHAT_MIN_HEIGHT = 240
export function clampChatHeight(height, max) {
  return Math.round(Math.max(CHAT_MIN_HEIGHT, Math.min(height, Math.max(CHAT_MIN_HEIGHT, max))))
}

// 투명 모드에서 보이는 최근 메시지 수
export const CLEAR_RECENT = 5
