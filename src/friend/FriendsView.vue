<script setup>
// 친구 화면. 로그인 뒤 첫 화면입니다 (12.11 결정: 첫 화면은 친구 목록).
// 위에서부터 받은 워크스페이스 초대, 받은 친구 요청, 친구 검색, 친구 목록 순서이고 모양은 prototype-site의 list(true)와 같습니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import AppShell from '../app/AppShell.vue'
import SlideName from '../app/SlideName.vue'
import { shortName } from '../app/slideName.js'
import UserAvatar from '../app/UserAvatar.vue'
import AddFriendDialog from './AddFriendDialog.vue'
import FriendEmpty from './FriendEmpty.vue'
import TourCard from '../tour/TourCard.vue'
import SearchEmpty from './SearchEmpty.vue'
import { matchFriends, useFriendStore } from './store.js'
import { messageFor } from './messages.js'
import { PRESENCE_LABEL, presenceState, presenceText } from './presence.js'
import { inviteMessage, useInviteStore } from '../chat/invites.js'
import { useNotificationStore } from '../app/notifications.js'
import { directChatLocation, useDirectChatStore } from '../chat/direct.js'
import ChatIcon from '../chat/ChatIcon.vue'

const auth = useAuthStore()
const friend = useFriendStore()
const invites = useInviteStore()
const notification = useNotificationStore()
const direct = useDirectChatStore()
const router = useRouter()
const route = useRoute()

const addDialog = ref(null)
const addButton = ref(null)
const removeDialog = ref(null)
const selectedFriend = ref(null)
const removing = ref(false)
const removeError = ref('')
const searchInput = ref(null)
const query = ref('')
const loadError = ref('')
const answering = ref(null) // 지금 응답 중인 요청의 requesterUserId
const answeringInvite = ref(null) // 지금 응답 중인 초대의 inviteToken

const openingChat = ref(null)

const shown = computed(() => matchFriends(friend.friends, query.value))

// 마지막 접속은 줄에 마우스를 올리거나 줄 안의 버튼에 키보드 포커스가 갔을 때만 보입니다. Esc로 닫습니다.
const hovered = ref(null) // 말풍선을 띄울 친구의 userId
const focused = ref(null)
const tipFor = computed(() => hovered.value ?? focused.value)
const now = ref(Date.now()) // '5분 전'의 기준 시각
const stateOf = f => presenceState(f, friend.presenceStale)
const tipText = f => presenceText(f, friend.presenceStale, now.value)

function onRowHover(id) {
  now.value = Date.now()
  hovered.value = id
}

function onRowFocus(event, id) {
  if (!event.target.matches(':focus-visible')) return
  now.value = Date.now()
  focused.value = id
}

function hideTip() {
  hovered.value = null
  focused.value = null
}

const onKey = event => { if (event.key === 'Escape') hideTip() }
const clock = setInterval(() => { now.value = Date.now() }, 30_000)
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  clearInterval(clock)
  document.removeEventListener('keydown', onKey)
})

// 알림은 헤더 틀(AppShell)이 한 곳에서 띄웁니다. 실시간 알림과 겹쳐 두 개가 쌓이지 않게 합니다.
const showToast = text => notification.showToast(text)

// 로그인이 만료되면 로그인 화면으로 보내고, 다시 로그인하면 이 화면으로 돌아옵니다.
function expired() {
  auth.clear()
  friend.reset()
  router.replace({ name: 'login', query: route.fullPath === '/' ? {} : { redirect: route.fullPath } })
}

async function load() {
  loadError.value = ''
  try {
    await Promise.all([friend.load(), invites.load()])
  } catch (e) {
    if (e.status === 401) return expired()
    loadError.value = messageFor(e)
  }
}

async function startChat(item) {
  if (openingChat.value !== null) return
  openingChat.value = item.userId
  try {
    const chat = await direct.open(item.userId)
    if (chat && route.name === 'friends') await router.push(directChatLocation(chat.chatroomId))
  } catch (error) {
    if (error.status === 401) return expired()
    showToast(error.message)
  } finally {
    openingChat.value = null
  }
}

async function answer(request, accept) {
  answering.value = request.requesterUserId
  try {
    await friend.respond(request.requesterUserId, accept)
  } catch (e) {
    if (e.status === 401) return expired()
    showToast(messageFor(e))
  } finally {
    answering.value = null
  }
}

async function confirmRemoval(target) {
  selectedFriend.value = target
  removeError.value = ''
  await nextTick()
  removeDialog.value?.showModal()
}

async function removeFriend() {
  if (removing.value) return
  const target = selectedFriend.value
  removing.value = true
  removeError.value = ''
  try {
    await friend.remove(target.userId)
    removeDialog.value?.close()
    const nextFocus = searchInput.value ?? addButton.value
    nextFocus?.focus()
    showToast(`${shortName(target.nickname)}님을 친구 목록에서 삭제했어요`)
  } catch (e) {
    if (e.status === 401) {
      removeDialog.value?.close()
      return expired()
    }
    removeError.value = messageFor(e)
  } finally {
    removing.value = false
  }
}

// 수락하면 목록에서 빠지고 그 워크스페이스로 바로 들어갑니다. 거절하면 목록에서만 빠집니다.
async function answerInvite(invite, accept) {
  answeringInvite.value = invite.inviteToken
  try {
    const result = await invites.respond(invite, accept)
    if (accept) await router.push({ name: 'workspace-chat', params: { id: result.chatroomId } })
    else showToast(`'${invite.name}' 초대를 거절했어요`)
  } catch (e) {
    if (e.status === 401) return expired()
    showToast(inviteMessage(e))
  } finally {
    answeringInvite.value = null
  }
}

function clearSearch() {
  query.value = ''
  searchInput.value.focus()
}

const expiresLabel = at => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '까지'

onMounted(load)
</script>

<template>
  <AppShell>
    <section class="home">
      <div class="row">
        <h2>친구 목록</h2>
        <button ref="addButton" type="button" class="primary add-friend" @click="addDialog.open()">
          <ChatIcon name="plus" />친구 추가
        </button>
      </div>

      <div class="split">
        <div class="content">
          <TourCard />
          <div v-if="loadError" class="vignette load-error" role="alert">
            <h3>{{ loadError }}</h3>
            <button type="button" class="outline" :disabled="friend.loading" @click="load">다시 불러오기</button>
          </div>

          <template v-else-if="friend.loaded">
            <template v-if="invites.received.length">
              <h3 class="inbox-title">받은 워크스페이스 초대 <small>{{ invites.received.length }}</small></h3>
              <div v-for="i in invites.received" :key="i.inviteToken" class="item request invite">
                <span class="avatar yellow" aria-hidden="true">{{ i.name.slice(0, 1) }}</span>
                <span class="grow"><span><b class="short-name" :title="i.nickname">{{ i.nickname }}</b>님이 <b class="short-name" :title="i.name">{{ i.name }}</b> 워크스페이스에 초대했어요</span><small>{{ expiresLabel(i.expiresAt) }}</small></span>
                <button type="button" class="primary small" :disabled="answeringInvite !== null" @click="answerInvite(i, true)">수락</button>
                <button type="button" class="outline small" :disabled="answeringInvite !== null" @click="answerInvite(i, false)">거절</button>
              </div>
            </template>
            <template v-if="friend.received.length">
              <h3 class="inbox-title">받은 친구 요청 <small>{{ friend.received.length }}</small></h3>
              <div v-for="r in friend.received" :key="r.requesterUserId" class="item request">
                <UserAvatar :name="r.nickname" />
                <span class="grow"><span><b class="short-name" :title="r.nickname">{{ r.nickname }}</b>님이 친구 요청을 보냈어요</span><small>@{{ r.loginId }}</small></span>
                <button type="button" class="primary small" :disabled="answering !== null" @click="answer(r, true)">수락</button>
                <button type="button" class="outline small" :disabled="answering !== null" @click="answer(r, false)">거절</button>
              </div>
            </template>
            <h3 v-if="friend.received.length || invites.received.length" class="inbox-title">친구</h3>

            <template v-if="friend.friends.length">
              <input
                id="friend-search"
                ref="searchInput"
                v-model="query"
                type="search"
                aria-label="친구 검색"
                placeholder="친구 이름 검색"
              >
              <div v-for="f in shown" :key="f.userId" class="item friend-row" data-slide-host :class="stateOf(f)"
                @mouseenter="onRowHover(f.userId)" @mouseleave="hovered = null"
                @focusin="onRowFocus($event, f.userId)" @focusout="focused = null">
                <span class="friend-avatar"><UserAvatar :name="f.nickname" /></span>
                <span class="grow"><SlideName>{{ f.nickname }}</SlideName> <small class="state">@{{ f.loginId }}</small><span class="presence-label">, {{ PRESENCE_LABEL[stateOf(f)] }}</span></span>
                <span v-show="tipFor === f.userId" :id="`presence-${f.userId}`" class="presence-tip" role="tooltip">{{ tipText(f) }}</span>
                <button type="button" class="outline small friend-chat-button" :disabled="openingChat !== null"
                  :aria-label="`${f.nickname}님과 1:1 채팅`" :aria-describedby="`presence-${f.userId}`" @click="startChat(f)">
                  <ChatIcon name="chat" />
                  {{ openingChat === f.userId ? '여는 중…' : '채팅' }}
                </button>
                <button type="button" class="outline small" :aria-label="`${f.nickname} 친구 삭제`" @click="confirmRemoval(f)">삭제</button>
              </div>
              <div v-if="!shown.length" class="search-result"><SearchEmpty @clear="clearSearch" /></div>
            </template>
            <FriendEmpty v-else />
          </template>
          <p v-else class="friends-loading" role="status">친구 목록을 불러오는 중…</p>
        </div>
      </div>
    </section>

    <AddFriendDialog ref="addDialog" @sent="id => showToast(`${id}님에게 친구 요청을 보냈어요`)" @expired="expired" />
    <dialog
      ref="removeDialog"
      class="app-dialog remove-friend-dialog"
      aria-labelledby="remove-friend-title"
      aria-describedby="remove-friend-target"
      @cancel="removing && $event.preventDefault()"
    >
      <h3 id="remove-friend-title">친구를 삭제할까요?</h3>
      <p v-if="selectedFriend" id="remove-friend-target"><span class="short-name" :title="selectedFriend.nickname">{{ selectedFriend.nickname }}</span> (@{{ selectedFriend.loginId }})</p>
      <p v-if="removeError" role="alert">{{ removeError }}</p>
      <div class="row">
        <button type="button" class="outline" autofocus :disabled="removing" @click="removeDialog.close()">취소</button>
        <button type="button" class="danger-button" :disabled="removing" @click="removeFriend">삭제</button>
      </div>
    </dialog>
  </AppShell>
</template>

<style scoped>
.remove-friend-dialog { max-width: min(380px, calc(100vw - 32px)); }
.remove-friend-dialog .row { justify-content: flex-end; margin-bottom: 0; }
.remove-friend-dialog .row .outline { margin: 0; }
.remove-friend-dialog p { overflow-wrap: anywhere; }
</style>
