// 로그인 토큰은 탭마다 따로라서, 새 탭에 붙여넣은 에이전트 링크는 사람이 열었는지 스스로 알 수 없다.
// 같은 브라우저에 로그인한 MeetingPeek 탭이 열려 있는지만 물어본다. 토큰이나 사용자 정보는 주고받지 않는다.
const CHANNEL = 'meetingpeek.login-check'
const WAIT_MS = 400

// 앱의 모든 탭이 켜질 때 한 번 부른다. 로그인한 탭만 대답한다.
export function answerLoginCheck(isLoggedIn) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = ({ data }) => { if (data === 'ask' && isLoggedIn()) channel.postMessage('yes') }
  return () => channel.close()
}

// 로그인한 다른 탭이 있으면 true. 대답이 없으면 없는 것으로 본다.
export function loggedInElsewhere(wait = WAIT_MS) {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false)
  return new Promise(resolve => {
    const channel = new BroadcastChannel(CHANNEL)
    const finish = found => {
      clearTimeout(timer)
      channel.close()
      resolve(found)
    }
    const timer = setTimeout(() => finish(false), wait)
    channel.onmessage = ({ data }) => { if (data === 'yes') finish(true) }
    channel.postMessage('ask')
  })
}
