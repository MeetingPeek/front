<script setup>
// 친구 화면. 로그인 뒤 첫 화면입니다 (12.11 결정: 첫 화면은 친구 목록).
// 위에서부터 받은 요청, 친구 검색, 친구 목록 순서이고 모양은 prototype-site의 list(true)와 같습니다.
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../auth/store.js'
import AppShell from '../app/AppShell.vue'
import UserAvatar from '../app/UserAvatar.vue'
import AddFriendDialog from './AddFriendDialog.vue'
import FriendEmpty from './FriendEmpty.vue'
import SearchEmpty from './SearchEmpty.vue'
import { matchFriends, useFriendStore } from './store.js'
import { messageFor } from './messages.js'

const auth = useAuthStore()
const friend = useFriendStore()
const router = useRouter()
const route = useRoute()

const addDialog = ref(null)
const searchInput = ref(null)
const query = ref('')
const loadError = ref('')
const answering = ref(null) // 지금 응답 중인 요청의 requesterUserId
const toast = ref('')
const toastKey = ref(0) // 같은 문구가 연달아 와도 알림을 새로 그려서 애니메이션이 다시 돌게 합니다.
let toastTimer

const shown = computed(() => matchFriends(friend.friends, query.value))

function showToast(text) {
  clearTimeout(toastTimer)
  toast.value = text
  toastKey.value += 1
  toastTimer = setTimeout(() => (toast.value = ''), 2600)
}

// 로그인이 만료되면 로그인 화면으로 보내고, 다시 로그인하면 이 화면으로 돌아옵니다.
function expired() {
  auth.clear()
  friend.reset()
  router.replace({ name: 'login', query: route.fullPath === '/' ? {} : { redirect: route.fullPath } })
}

async function load() {
  loadError.value = ''
  try {
    await friend.load()
  } catch (e) {
    if (e.status === 401) return expired()
    loadError.value = messageFor(e)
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

function clearSearch() {
  query.value = ''
  searchInput.value.focus()
}

onMounted(load)
</script>

<template>
  <AppShell>
    <section class="home">
      <div class="row">
        <h2>친구 목록</h2>
        <button type="button" class="primary add-friend" @click="addDialog.open()">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>
          친구 추가
        </button>
      </div>

      <div class="split">
        <div class="content">
          <div v-if="loadError" class="vignette load-error" role="alert">
            <h3>{{ loadError }}</h3>
            <button type="button" class="outline" :disabled="friend.loading" @click="load">다시 불러오기</button>
          </div>

          <template v-else-if="friend.loaded">
            <template v-if="friend.received.length">
              <h3 class="inbox-title">받은 요청 <small>{{ friend.received.length }}</small></h3>
              <div v-for="r in friend.received" :key="r.requesterUserId" class="item request">
                <UserAvatar :name="r.nickname" />
                <span class="grow"><span><b>{{ r.nickname }}</b>님이 친구 요청을 보냈어요</span><small>@{{ r.loginId }}</small></span>
                <button type="button" class="primary small" :disabled="answering !== null" @click="answer(r, true)">수락</button>
                <button type="button" class="outline small" :disabled="answering !== null" @click="answer(r, false)">거절</button>
              </div>
              <h3 class="inbox-title">친구</h3>
            </template>

            <template v-if="friend.friends.length">
              <input
                id="friend-search"
                ref="searchInput"
                v-model="query"
                type="search"
                aria-label="친구 검색"
                placeholder="친구 이름 검색"
              >
              <div v-for="f in shown" :key="f.userId" class="item friend-row">
                <UserAvatar :name="f.nickname" />
                <span class="grow">{{ f.nickname }}</span>
                <small class="state">@{{ f.loginId }}</small>
              </div>
              <div v-if="!shown.length" class="search-result"><SearchEmpty @clear="clearSearch" /></div>
            </template>
            <FriendEmpty v-else />
          </template>
        </div>
      </div>
    </section>

    <AddFriendDialog ref="addDialog" @sent="id => showToast(`${id}님에게 친구 요청을 보냈어요`)" @expired="expired" />
    <div v-if="toast" :key="toastKey" class="toast" role="status">{{ toast }}</div>
  </AppShell>
</template>
