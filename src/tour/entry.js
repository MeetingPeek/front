// 체험으로 들어오고 나가는 길. 어디서 들어왔든 나가면 원래 화면으로 돌아간다.
const EPISODE_IDS = ['memo', 'find', 'team', 'why', 'plan', 'agent']

// 로그인하지 않아도 볼 수 있고(meta.open), 로그인을 확인하는 요청도 보내지 않는다.
export const tourRoutes = [{
  path: `/tour/:episode(${EPISODE_IDS.join('|')})?`,
  name: 'tour',
  component: () => import('./TourView.vue'),
  meta: { open: true },
}]
export const episodeLocation = episode => ({ name: 'tour', params: { episode } })

// 누른 카드의 자리. 다음에 열리는 무대가 한 번만 쓴다.
let origin = null
export function rememberOrigin(event) {
  const r = event.currentTarget.getBoundingClientRect()
  origin = `inset(${[r.top, innerWidth - r.right, innerHeight - r.bottom, r.left].map(n => Math.max(0, n) + 'px').join(' ')} round 18px)`
}
export function takeOrigin() {
  const taken = origin
  origin = null
  return taken
}

const cameFrom = () => history.state?.back ?? null
// 링크로 바로 들어왔으면 돌아갈 곳이 없으니 홈으로 간다. 로그인 전이면 가드가 로그인 화면으로 보낸다.
export const leave = router => (cameFrom() ? router.back() : router.replace('/'))
export const openShelf = router => (cameFrom() === '/tour' ? router.back() : router.replace({ name: 'tour' }))
