<script setup>
import { onMounted, ref } from 'vue'
import { useDirectChatStore, directChatLocation, directChatName } from '../chat/direct.js'
import { nicknameInitials } from './nickname.js'
import SlideName from './SlideName.vue'
import { hasUnreadActivity } from '../chat/rooms.js'
import './chat-rail.css'

defineProps({
  rooms: { type: Array, required: true },
  selectedRoomId: { type: Number, default: null },
})

const emit = defineEmits(['workspace-open'])
const direct = useDirectChatStore()
const palettes = ['tile-sun', 'tile-sky', 'tile-mint', 'tile-pink']
// 안 읽은 메시지가 있으면 읽어 주는 이름에도 넣는다.
const directLabel = chat => `${directChatName(chat)}님과 1:1 채팅` + (chat.unreadCount ? `, 안 읽은 메시지 ${chat.unreadCount}개` : '')
const initials = name => /^[가-힣]/.test(name) ? name[0] : name.slice(0, 2).toUpperCase()

// 펼치면 이름을 함께 보여 준다. 화면을 옮기거나 새로고침해도 그대로 둔다.
const EXPANDED_KEY = 'meetingpeek.railExpanded'
const readExpanded = () => { try { return localStorage.getItem(EXPANDED_KEY) === '1' } catch { return false } }
const expanded = ref(readExpanded())

function toggle() {
  expanded.value = !expanded.value
  try { localStorage.setItem(EXPANDED_KEY, expanded.value ? '1' : '0') } catch { /* 저장 못 해도 동작은 같다 */ }
}

onMounted(() => {
  if (!direct.loaded) direct.load().catch(() => {})
})
</script>

<template>
  <nav class="workspace-rail" :class="{ expanded }" aria-label="워크스페이스 및 1:1 채팅">
    <div id="rail-list" class="rail-list">
      <div v-if="rooms.length || $slots.workspaceAction" class="rail-group" role="group" aria-label="워크스페이스">
        <RouterLink v-for="(room, index) in rooms" :key="room.chatroomId"
          :to="{ name: 'workspace-chat', params: { id: room.chatroomId } }"
          class="rail-item" :class="{ selected: selectedRoomId === room.chatroomId }"
          :aria-label="hasUnreadActivity(room) ? room.name + ', 새 활동' : room.name"
          :title="expanded ? undefined : room.name" data-slide-host @click="emit('workspace-open', room.chatroomId)">
          <span class="workspace-tile" :class="palettes[index % palettes.length]">
            {{ initials(room.name) }}
            <span v-if="hasUnreadActivity(room)" class="rail-activity-dot" aria-hidden="true"></span>
          </span>
          <SlideName v-if="expanded" class="rail-name">{{ room.name }}</SlideName>
        </RouterLink>
        <slot name="workspaceAction" :expanded="expanded" />
      </div>
      <div v-if="direct.conversations.length" class="rail-group direct-rail" role="group" aria-label="1:1 채팅">
        <RouterLink v-for="chat in direct.conversations" :key="chat.chatroomId" :to="directChatLocation(chat.chatroomId)"
          class="rail-item" active-class="" exact-active-class="selected"
          :aria-label="directLabel(chat)" :title="expanded ? undefined : directLabel(chat)" data-slide-host>
          <span class="workspace-tile direct-tile">
            {{ nicknameInitials(directChatName(chat)) }}
            <span v-if="chat.unreadCount" class="rail-badge" aria-hidden="true">{{ chat.unreadCount > 99 ? '99+' : chat.unreadCount }}</span>
          </span>
          <SlideName v-if="expanded" class="rail-name">{{ directChatName(chat) }}</SlideName>
        </RouterLink>
      </div>
    </div>
    <button type="button" class="rail-toggle" :aria-expanded="expanded" aria-controls="rail-list"
      :aria-label="expanded ? '이름 접기' : '이름 펼치기'" :title="expanded ? '이름 접기' : '이름 펼치기'" @click="toggle">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m9 5 7 7-7 7" />
      </svg>
    </button>
  </nav>
</template>
