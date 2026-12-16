# MeetingPeek Front

MeetingPeek의 Vue 프론트엔드. 예시 화면을 공유하는 prototype-site와 분리해 개발합니다.

구현은 관련 Issue 번호를 브랜치와 PR에 연결합니다. 공통 API에 영향을 주는 변경은 요청과 응답 예시를 PR에 첨부합니다.

## 실행

Node.js 22.17 환경에서 확인했습니다.

```sh
npm ci
npm run dev
```

터미널에 표시된 주소에서 첫 번째 채팅과 두 번째 채팅을 차례로 선택합니다. 메모가 왼쪽에서 오른쪽으로 이동하고, 현재로 돌아오면 삭제된 상태입니다. 예시 JSON만 읽으며 외부 요청이나 실제 데이터 변경은 없습니다.

## 검증

```sh
npm test
npm run build
```

[회의 이벤트 계약 초안](docs/events.md)과 [예시 데이터](src/replay/events.json)는 서버 연동 전 검토용입니다.
