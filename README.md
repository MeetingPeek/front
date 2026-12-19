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

배포용 파일은 `npm run build`로 생성하고 `npm run preview`로 확인합니다.
