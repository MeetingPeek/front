# MeetingPeek Front

MeetingPeek의 Vue 프론트엔드. 예시 화면을 공유하는 prototype-site와 분리해 개발합니다.

구현은 관련 Issue 번호를 브랜치와 PR에 연결합니다. 공통 API에 영향을 주는 변경은 요청과 응답 예시를 PR에 첨부합니다.

## 로컬 실행

Node.js 22.17과 npm으로 확인했습니다. 저장소 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

터미널에 표시된 주소를 열면 MeetingPeek 로고와 개발 환경 안내가 표시됩니다. 백엔드나 환경 변수 없이 실행할 수 있습니다.

배포용 파일은 `npm run build`로 생성하고 `npm run preview`로 확인합니다.

## 복기 실험

개발 서버 주소 뒤에 `/replay`를 붙입니다. 예시 회의에서 순번 2와 4의 채팅을 선택하면 메모가 왼쪽에서 오른쪽으로 이동합니다. 현재로 돌아가면 삭제된 상태입니다.

`npm test`로 복기와 잘못된 순번 감지를 확인합니다. [API 초안](docs/events.md)과 [예시 기록](src/replay/events.json)은 실제 서버 연결 전 검토용입니다.
