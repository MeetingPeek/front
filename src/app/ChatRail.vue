<script setup>
import { onMounted } from 'vue'
import { useDirectChatStore, directChatLocation, directChatName } from '../chat/direct.js'
import './chat-rail.css'

defineProps({
  rooms: { type: Array, required: true },
  selectedRoomId: { type: Number, default: null },
})

const direct = useDirectChatStore()
const palettes = ['tile-sun', 'tile-sky', 'tile-mint', 'tile-pink']
// 안 읽은 메시지가 있으면 읽어 주는 이름에도 넣는다.
const directLabel = chat => `${directChatName(chat)}님과 1:1 채팅` + (chat.unreadCount ? `, 안 읽은 메시지 ${chat.unreadCount}개` : '')
const initials = name => /^[가-힣]/.test(name) ? name[0] : name.slice(0, 2).toUpperCase()

onMounted(() => {
  if (!direct.loaded) direct.load().catch(() => {})
})
</script>

<template>
  <nav class="workspace-rail" aria-label="워크스페이스 및 1:1 채팅">
    <div v-if="rooms.length || $slots.workspaceAction" class="rail-group" role="group" aria-label="워크스페이스">
      <RouterLink v-for="(room, index) in rooms" :key="room.chatroomId"
        :to="{ name: 'workspace-chat', params: { id: room.chatroomId } }"
        class="workspace-tile" :class="[palettes[index % palettes.length], { selected: selectedRoomId === room.chatroomId }]"
        :aria-label="room.name" :title="room.name">
        {{ initials(room.name) }}
      </RouterLink>
      <slot name="workspaceAction" />
    </div>
    <div v-if="direct.chats.length" class="rail-group direct-rail" role="group" aria-label="1:1 채팅">
      <RouterLink v-for="chat in direct.chats" :key="chat.chatroomId" :to="directChatLocation(chat.chatroomId)"
        class="workspace-tile direct-tile" active-class="" exact-active-class="selected"
        :aria-label="directLabel(chat)" :title="directLabel(chat)">
        {{ directChatName(chat).slice(-2) }}
        <span v-if="chat.unreadCount" class="rail-badge" aria-hidden="true">{{ chat.unreadCount > 99 ? '99+' : chat.unreadCount }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
