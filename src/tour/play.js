// 체험 한 편을 진행한다. 정해진 각본대로만 움직이고 서버를 부르지 않는다.
// TourStage.vue가 그려 둔 틀(root) 안만 고치고, 돌려준 함수를 부르면 타이머와 이벤트를 모두 멈춘다.
import { CHAT, CLOCK, LAST, LINES, MEMOS, isShown } from './story.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const ANY_KEY = '입력창을 누르거나 아무 키나 두드려 보세요.'

export function play(root, episode, { calm = false, onExit, onStart, onMore, onDone }) {
  const $ = id => root.querySelector('#' + id)
  let t = LAST, run = 0, target = null, idle = null, helpTimer = null, script = null, restored = false, only = null, edits = {}, seeking = false

  /* ---------- 보드와 채팅 ---------- */
  for (const m of MEMOS) { const el = document.createElement('button'); el.className = 'memo'; el.id = 'm-' + m.id; el.tabIndex = -1; el.style.cssText = `left:${m.x}px;top:${m.y}px;--c:var(--${m.c})`; $('board').append(el) }
  $('lines').innerHTML = '<defs><marker id="h" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#0a1831"/></marker></defs>' + LINES.map(([p, q], i) => {
    const a = MEMOS.find(m => m.id === p), b = MEMOS.find(m => m.id === q), side = a.y === b.y
    return `<line id="l-${i}" marker-end="url(#h)" x1="${a.x + (side ? 142 : 69)}" y1="${a.y + (side ? 56 : 116)}" x2="${b.x + (side ? -4 : 69)}" y2="${b.y + (side ? 56 : -4)}"/>` }).join('')
  $('guide').innerHTML = $('peek').innerHTML.replace('id="gaze"', '')

  function post(box, who, text, at = LAST) {
    const el = document.createElement('div'), mine = who === '나'
    el.className = 'msg' + (mine ? ' mine' : ''); el.dataset.at = at
    el.innerHTML = '<span class="ava"></span><div><small></small><p></p></div>'
    const ava = el.firstChild; ava.textContent = who.slice(0, 2); if (mine) ava.classList.add('mine'); else if (who !== '지호') ava.classList.add('ai')
    el.querySelector('small').textContent = who; el.querySelector('p').textContent = text; box.append(el); box.scrollTop = 1e5; return el
  }
  async function reply(box, who, text, r) {
    await wait(600); if (r !== run) return null
    const el = post(box, who, '···'); await wait(900); if (r !== run) return null
    el.querySelector('p').textContent = text; box.scrollTop = 1e5; return el
  }
  function show(next, flash) {
    t = next; const past = t < LAST
    root.classList.toggle('past', past)
    for (const m of MEMOS) {
      const el = $('m-' + m.id), text = edits[m.id] ?? m.text(t)
      const on = only ? only.includes(m.id) : isShown(m, t, restored)
      if (on && el.textContent !== text) { el.textContent = text; if (flash) blink(el) }
      el.classList.toggle('off', !on)
    }
    LINES.forEach(([p, q, from], i) => { $('l-' + i).style.opacity = t >= from && (!only || only.includes(p) && only.includes(q)) ? 1 : 0 })
    $('fill').style.width = $('knob').style.left = t / LAST * 100 + '%'
    $('time').textContent = $('stamp').textContent = CLOCK[t]; $('track').setAttribute('aria-valuenow', t); $('track').setAttribute('aria-valuetext', CLOCK[t])
    let now = null
    for (const el of $('log').children) { const at = +el.dataset.at; el.classList.toggle('after', past && at > t); el.classList.toggle('now', past && at === t); if (at === t) now = el }
    if (past && now) $('log').scrollTo({ top: now.offsetTop - $('log').offsetTop - 60, behavior: 'smooth' }); else $('log').scrollTop = 1e5
  }
  function blink(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash') }
  function fit() {
    const w = $('stage').clientWidth, h = $('stage').clientHeight, small = w < 700, top = small ? 12 : 60, bottom = small ? 165 : 120, left = small ? 0 : w > 900 ? 305 : 60
    const z = Math.min(1.25, (w - left - 50) / 630, (h - top - bottom) / 410)
    $('board').style.transform = `translate(${left + (w - left - 624 * z) / 2}px,${top + (h - top - bottom - 406 * z) / 2}px) scale(${z})`
  }

  /* ---------- 피크의 말, 시선, 도움 ---------- */
  const outside = () => !$('lobby').classList.contains('gone')
  const bubble = () => $(outside() ? 'hello' : 'bubble')
  const say = html => { bubble().innerHTML = html ? `<div class="say">${html}</div>` : '' }
  function look() {
    const who = $(outside() ? 'guide' : 'peek'), gaze = who.querySelector('.gaze'), p = who.getBoundingClientRect(), r = target?.getBoundingClientRect()
    if (!r || target === who) return void (gaze.style.transform = '')
    const dx = r.left + r.width / 2 - p.left - p.width / 2, dy = r.top + r.height / 2 - p.top - p.height / 2, d = Math.hypot(dx, dy) || 1
    gaze.style.transform = `translate(${dx / d * 11}px,${dy / d * 11}px)`
  }
  // 다음에 누를 곳을 하나만 알린다. 한참 가만히 있으면 '대신 해 줘'가 나온다.
  function aim(el, act = () => el.click()) {
    target?.classList.remove('hot'); $('ghost').classList.remove('on'); clearTimeout(idle); clearTimeout(helpTimer); target = el; look()
    if (!el) return
    el.classList.add('hot')
    helpTimer = setTimeout(() => {
      const box = bubble().firstElementChild; if (!box || box.querySelector('.help')) return
      const button = document.createElement('button'); button.className = 'help'; button.textContent = '대신 해 줘'; button.onclick = act; box.append(button)
    }, 6000)
  }
  // 누르면 한 번만 일어나는 일
  function tap(el, act) { const once = () => { el.onclick = null; aim(null); act() }; el.onclick = once; aim(el, once) }
  const step = n => { [...$('steps').children].forEach((el, i) => el.classList.toggle('on', i < n)) }

  /* ---------- 각본대로 써지는 입력창 ---------- */
  function ask(box, text, done) {
    script = { box, text, done, n: 0 }
    box.onclick = async () => { const mine = script, r = run; while (script && script === mine && r === run) { type(1); await wait(45) } }
    aim(box)
  }
  function type(n) {
    if (!script) return
    const { box, text } = script; script.n = Math.min(text.length, script.n + n)
    box.classList.add('typing'); box.querySelector('span').textContent = text.slice(0, script.n)
    if (script.n < text.length) return
    const { done } = script, r = run; script = null; aim(null)
    setTimeout(() => { if (r !== run) return; if (box.dataset.empty) { box.classList.remove('typing'); box.querySelector('span').textContent = box.dataset.empty } done() }, 350)
  }

  /* ---------- 장소 ---------- */
  function enterMeeting(chat = CHAT) {
    say(''); $('lobby').classList.add('gone'); $('title').textContent = '점심시간 10분을 돌려주는 법'
    $('log').innerHTML = ''; chat.forEach(([who, text], i) => post($('log'), who, text, chat === CHAT ? i : LAST)); fit(); show(LAST)
  }
  function lobby(html, title = '한끼 픽업', people = ['나', '지호']) {
    $('lobby').classList.remove('gone'); $('title').textContent = title; $('rooms').innerHTML = html; $('people').innerHTML = `<small>멤버 ${people.length}</small>` + people.map(p => `<p><span class="ava ${p === '나' ? 'mine' : ''}">${p}</span>${p}</p>`).join('')
  }
  const tabs = on => `<h2>한끼 픽업</h2><div class="tabs"><span class="${on ? '' : 'on'}">회의 목록</span><span class="${on ? 'on' : ''}">공용 채팅</span></div>`
  const ROOM = '<b>점심시간 10분을 돌려주는 법</b>'

  function finish(text) {
    onDone(); aim(null)
    say(`${text}<div class="go"><button id="mine">우리 팀 회의 시작하기</button><button id="others">다른 체험 보기</button></div>`)
    $('mine').onclick = onStart; $('others').onclick = onMore
  }

  /* ---------- 체험들 ---------- */
  const EPISODES = {
    memo: { steps: 5, start() {
      lobby(tabs(0) + `<div class="room">${ROOM}<button class="new" id="enter">못 본 변경 6</button><small>지호, 방금</small></div>`)
      say('30분 늦으셨네요!<br><b>못 본 변경</b>을 눌러 보세요.')
      tap($('enter'), () => {
        enterMeeting(); step(1)
        say('그동안 이렇게 됐어요.<ul><li><div><small>정해진 것</small>주문 번호로 바로 수령</div></li><li><button id="why"><small>바뀐 것</small>5분마다 10명 → 5명</button></li><li><div><small>빠진 것</small>픽업 알림</div></li></ul>')
        tap($('why'), async () => {
          const r = run; step(2); say(''); show(5); await wait(1000); if (r !== run) return
          show(6, true); say('이 말 때문에 바뀌었어요.'); await wait(1900); if (r !== run) return
          say('막대를 왼쪽으로 끌어 보세요.<br>사라진 <b>픽업 알림</b>이 있어요.'); seeking = true; aim($('knob'), () => glide(2))
          idle = setTimeout(ghost, 1200)
        })
      })
    } },
    find: { steps: 2, start() {
      lobby(tabs(1) + '<div class="log" id="talk"></div><button class="write" id="talkbox" data-empty="메시지 입력, @피크로 물어보기"><span>메시지 입력, @피크로 물어보기</span><i>↑</i></button>')
      post($('talk'), '지호', '발표에 지난주 회의 내용을 넣어야 해요'); post($('talk'), '지호', '근데 배달은 왜 뺐더라…?')
      say('저한테 물어보세요!<br>' + ANY_KEY)
      ask($('talkbox'), '@피크 배달은 왜 뺐지?', async () => {
        const r = run; post($('talk'), '나', '@피크 배달은 왜 뺐지?'); step(1); say('')
        const el = await reply($('talk'), '피크', '한 끼에 3천 원이 더 들어서 뺐어요.', r); if (!el) return
        const link = document.createElement('button'); link.className = 'source'; link.innerHTML = '<b>점심시간 10분을 돌려주는 법</b><small>12:14 지호, 한 끼에 3천 원 더 들어서 뺄게요</small>'
        el.lastChild.append(link); $('talk').scrollTop = 1e5; say('그 회의를 찾아 왔어요. 눌러 보세요.')
        tap(link, async () => {
          const r = run; enterMeeting(); show(2); step(2); await wait(1300); if (r !== run) return
          show(3); say('배달을 뺀 바로 그 순간이에요.'); await wait(2300); if (r === run) finish('이제 회의록을 뒤지지 않아도 돼요.')
        })
      })
    } },
    team: { steps: 3, start() {
      lobby('<h2>워크스페이스 만들기</h2><button class="write name" id="name"><span>팀 이름</span></button>', '새 팀', ['나'])
      say('팀 이름부터 정해 볼까요?<br>' + ANY_KEY)
      ask($('name'), '한끼 픽업', () => {
        step(1); lobby(tabs(0) + '<div class="room"><b>아직 혼자예요</b><button class="new" id="copy">초대 링크 복사</button></div>', '한끼 픽업', ['나'])
        say('링크를 보내면 바로 들어올 수 있어요.')
        tap($('copy'), async () => {
          const r = run; step(2); $('copy').textContent = '복사했어요'; say(''); await wait(1100); if (r !== run) return
          lobby(tabs(0) + '<div class="room"><b>지호님이 들어왔어요!</b><button class="new" id="open">＋ 새 회의</button></div>'); $('people').lastChild.classList.add('join')
          say('다 모였네요. 회의를 열어 볼까요?')
          tap($('open'), async () => {
            const r = run; only = []; enterMeeting([['지호', '들어왔어요!']]); $('title').textContent = '첫 회의'; step(3); await wait(900); if (r !== run) return
            only = ['a']; show(LAST); post($('log'), '지호', '메모 하나 붙여 봤어요'); await wait(1500); if (r === run) finish('이제 같이 그리면 돼요.')
          })
        })
      })
    } },
    why: { steps: 3, start() {
      enterMeeting(); say('왜 5명이 됐을까요?<br><b>5분마다 5명</b> 메모를 눌러 보세요.<small>실제로는 오른쪽 버튼으로 눌러요.</small>')
      tap($('m-s'), () => {
        step(1); say('궁금한 걸 골라 보세요.<div class="go"><button id="ask">왜 이렇게 됐어?</button></div>')
        tap($('ask'), async () => {
          const r = run; step(2); say('회의 기록을 읽고 있어요…'); await wait(1100); if (r !== run) return
          say('식당에서 10명은 벅차다고 해서 5명으로 줄였어요.<ul><li><button id="src"><small>12:31 지호</small>식당에서 10명은 벅차대요</button></li></ul>')
          tap($('src'), async () => {
            const r = run; step(3); say(''); show(5); await wait(1000); if (r !== run) return
            show(6, true); say('바로 이때예요!'); await wait(2100); if (r === run) finish('메모마다 이유가 남아 있어요.')
          })
        })
      })
    } },
    plan: { steps: 3, start() {
      only = ['a', 'b']; enterMeeting([['지호', '첫날은 월요일 12시부터 해요'], ['나', '5분마다 5명씩 받고요'], ['지호', '수령은 주문 번호로 해요!'], ['지호', '쿠폰 이벤트는 나중에 생각해요']])
      say('얘기는 많은데 보드가 비었네요.<br><b>저를 누르면</b> 정리해 볼게요.')
      tap($('peek'), () => {
        step(1)
        const drafts = [['월요일\n12시부터', 20, 290], ['5분마다\n5명', 250, 290], ['주문 번호로\n바로 수령', 480, 290], ['쿠폰 이벤트', 480, 150]].map(([text, x, y], i) => {
          const el = document.createElement('button'); el.className = 'memo idea'; el.tabIndex = -1; el.textContent = text; el.style.cssText = `left:${x}px;top:${y}px;--c:var(--mint);animation-delay:${i * 90}ms`; $('board').append(el); return el })
        const extra = drafts.pop(); extra.classList.add('extra')
        say('점선은 아직 나만 보여요.<br><b>쿠폰 이벤트</b>는 눌러서 빼 볼까요?')
        tap(extra, () => {
          extra.remove(); step(2); say('좋아요! 이제 팀에 보여 줄까요?<div class="go"><button id="put">보드에 넣기</button></div>')
          tap($('put'), async () => {
            const r = run; step(3); say(''); for (const el of drafts) { el.classList.remove('idea'); blink(el); await wait(180); if (r !== run) return }
            await reply($('log'), '지호', '오, 벌써 정리됐네요!', r); await wait(700); if (r === run) finish('대화만 해도 보드가 채워져요.')
          })
        })
      })
    } },
    agent: { steps: 3, start() {
      enterMeeting(); say('평소 쓰는 AI도 회의에 부를 수 있어요.<br>누구를 부를까요?<div class="go pick"><button>클로드</button><button>뮤즈</button><button>닷츠</button></div>')
      const picks = [...root.querySelectorAll('.pick button')], call = name => {
        aim(null); step(1); post($('log'), name, '안녕하세요! 불러 주셔서 고마워요.'); say('손님 입장에서 봐 달라고 해 볼까요?<br>' + ANY_KEY)
        const line = '처음 주문하는 손님이라면 뭐가 불편할까?'
        ask($('write'), line, async () => {
          const r = run; post($('log'), '나', line); step(2); say(''); if (!await reply($('log'), name, '번호는 받았는데, 어디서 받는지 모르겠어요.', r)) return
          say('좋은 의견이네요!<br><b>주문 번호</b> 메모를 눌러 고쳐 볼까요?')
          tap($('m-q'), async () => { const r = run; edits = { q: '주문 번호 +\n수령 창구' }; show(LAST, true); step(3); say(''); await wait(1300); if (r === run) finish('회의에 좋은 눈이 하나 더 생겼어요.') })
        })
      }
      picks.forEach(el => { el.onclick = () => call(el.textContent) }); aim(picks[0])
    } },
  }

  /* 대표 체험의 뒷부분: 찾기 → 묻기 → 되살리기 */
  async function found() {
    const r = run; seeking = false; step(3); aim(null); $('track').blur(); blink($('m-n')); say('찾았다! 지운 메모도 그 자리에 있죠?'); await wait(1900); if (r !== run) return
    show(LAST); say('지호님께 물어볼까요?<br>' + ANY_KEY)
    const line = '따라잡았어요! 근데 픽업 알림은요?'
    ask($('write'), line, async () => {
      const r = run; post($('log'), '나', line); step(4); say(''); if (!await reply($('log'), '지호', '아깝긴 했어요. 다시 살릴까요?', r)) return
      await wait(500); if (r !== run) return
      say('제가 갖고 있었어요. 눌러 보세요.<button class="lost" id="lost">픽업 알림</button>'); tap($('lost'), restore)
    })
  }
  async function restore() {
    const r = run, from = $('lost').getBoundingClientRect(); say(''); restored = true; show(LAST); step(5)
    const el = $('m-n'), to = el.getBoundingClientRect(), z = $('board').getBoundingClientRect().width / 660
    if (!calm) el.animate([{ transform: `translate(${(from.left - to.left) / z}px,${(from.top - to.top) / z}px) scale(.8) rotate(-8deg)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.3,1.3,.5,1)' })
    $('peek').classList.add('jump'); await wait(1300); if (r === run) finish('이제 늦어도, 지워도 괜찮아요.')
  }

  /* 되감기: 어디서 멈춰도 다음으로 이어진다 */
  let dwell = null, dragging = false
  function ghost() { const s = $('stage').getBoundingClientRect(), r = $('knob').getBoundingClientRect(); $('ghost').style.left = r.left - s.left + 10 + 'px'; $('ghost').style.top = r.top - s.top + 10 + 'px'; $('ghost').classList.add('on') }
  function seek(next) {
    next = Math.max(0, Math.min(LAST, next)); if (next === t) return
    $('ghost').classList.remove('on'); clearTimeout(idle); show(next, true); look(); clearTimeout(dwell); dwell = setTimeout(settle, 700)
  }
  function settle() {
    clearTimeout(dwell); if (!seeking) return
    if (t >= 1 && t <= 4) { dragging = false; found() } else if (t === 0) glide(2)
    else if (!dragging) { say(t === LAST ? '막대를 왼쪽으로 끌어 보세요.' : '좋아요, 조금만 더 왼쪽으로!'); aim($('knob'), () => glide(2)) }
  }
  async function glide(to) {
    const r = run; seeking = dragging = false; aim(null); clearTimeout(dwell)
    while (t !== to) { show(t + Math.sign(to - t), true); await wait(260); if (r !== run) return }
    found()
  }
  const at = e => { const r = $('track').getBoundingClientRect(); return Math.round((e.clientX - r.left) / r.width * LAST) }
  $('track').onpointerdown = e => { if (!seeking) return; dragging = true; $('track').setPointerCapture(e.pointerId); seek(at(e)) }
  $('track').onpointermove = e => { if (dragging && seeking) seek(at(e)) }
  $('track').onpointerup = $('track').onpointercancel = () => { if (dragging) { dragging = false; settle() } }
  $('track').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && seeking) { e.preventDefault(); seek(t + d) } }

  /* ---------- 시작과 끝 ---------- */
  $('out').onclick = onExit
  // 엉뚱한 곳을 눌러도 막지 않고, 눌러 볼 곳만 살짝 흔든다
  root.addEventListener('pointerdown', e => {
    if (!target || target.contains(e.target) || e.target.closest('.line, .out, .help, .pick')) return
    target.classList.remove('nudge'); void target.offsetWidth; target.classList.add('nudge')
  })
  function onKey(e) {
    if (e.key === 'Escape') return onExit()
    if (!script || e.key === 'Tab' || e.target.closest?.('.out') || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault(); type(2)
  }
  const onResize = () => { fit(); look() }
  addEventListener('keydown', onKey)
  addEventListener('resize', onResize)
  $('steps').innerHTML = '<i></i>'.repeat(EPISODES[episode].steps)
  step(0); fit(); show(LAST); EPISODES[episode].start(); setTimeout(look, 600)

  return () => {
    run += 1; script = null; seeking = false
    clearTimeout(idle); clearTimeout(helpTimer); clearTimeout(dwell)
    removeEventListener('keydown', onKey); removeEventListener('resize', onResize)
  }
}
