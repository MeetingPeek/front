// 휴대폰처럼 좁은 화면인지. CSS의 반응형 기준(@media (max-width: 760px), tokens.css)과 같은 값을 쓴다.
import { ref } from 'vue'

const query = globalThis.matchMedia?.('(max-width: 760px)')
export const narrow = ref(query?.matches ?? false)
query?.addEventListener('change', e => { narrow.value = e.matches })
