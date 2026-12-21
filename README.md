# MeetingPeek Front

MeetingPeek의 Vue 프론트엔드. 예시 화면을 공유하는 prototype-site와 분리해 개발합니다.

구현은 관련 Issue 번호를 브랜치와 PR에 연결합니다. 공통 API에 영향을 주는 변경은 요청과 응답 예시를 PR에 첨부합니다.

## 로컬 실행

Node.js 22.17과 npm으로 확인했습니다. 저장소 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

터미널에 표시된 주소를 열면 로그인 화면이 표시됩니다. 로그인하려면 아래 인증 연동처럼 back을 함께 실행합니다.

## 인증 연동

로그인 화면은 back의 인증 API를 호출합니다. back을 `http://localhost:8080`에서 실행하고 front를 `http://localhost:5173`에서 엽니다. back의 `AUTH_FRONTEND_ORIGIN`과 front 주소가 같아야 구글 콜백과 가입 쿠키가 동작합니다. back 주소가 다르면 `.env.example`을 참고해 `.env.local`에 `VITE_API_BASE_URL`을 적습니다. 연동 순서와 오류 코드는 back의 `docs/auth.md`에 있습니다.

## 워크스페이스 채팅

로그인하면 친구 목록이 열립니다. 친구 요청, 수락/거절, 삭제와 워크스페이스 직접 초대는 실시간 알림으로 반영됩니다. 워크스페이스에 들어가면 회의 목록을 볼 수 있습니다. 멤버는 회의를 만들고 열 수 있으며, 방장과 해당 회의 작성자는 제목을 수정하거나 회의를 삭제할 수 있습니다. 회의 화면에는 실시간으로 동기화되는 회의 캔버스(다중 선택, 커서/펜 미리보기, 회의 접속자 표시)와 회의별 실시간 채팅이 함께 표시되며, 과거 시점 복기와 삭제된 요소 복구를 지원합니다.

`+` 버튼으로 워크스페이스를 만들고 초대 링크 발급이나 친구 직접 초대를 보낼 수 있습니다. 공용 채팅 탭에서는 워크스페이스 공용 채팅을 넓게 볼 수 있습니다.

Vite는 로컬에서 `/api`와 `/ws`를 back으로 전달합니다. 채팅 연결을 위해 back의 `CHAT_ALLOWED_ORIGIN`을 실제 브라우저 주소에 맞춰 주세요. 기본 개발 주소는 `http://localhost:5173`입니다.

배포용 파일은 `npm run build`로 생성하고 `npm run preview -- --port 5173`으로 확인합니다. 배포 환경에서는 프론트 주소의 `/api`와 `/ws`를 back으로 전달하고 `/ws`의 WebSocket 업그레이드를 허용합니다. 프론트 경로는 `index.html`로 연결합니다. 빌드할 때 `VITE_API_BASE_URL`을 지정하면 브라우저가 해당 주소로 직접 요청하므로, 별도 출처라면 back에서 채팅 REST CORS와 WebSocket Origin을 허용해야 합니다.
