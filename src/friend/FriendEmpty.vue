<!-- 친구가 없을 때 그림. prototype-site/app.js lonelyFriend()를 그대로 옮겼습니다.
     친구 추가 버튼에 마우스를 올리면 웃는 얼굴로 바뀝니다 (app.css .friend-*). -->
<template>
  <div class="friend-empty">
    <svg viewBox="0 0 260 224" fill="var(--sky)" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <ellipse cx="130" cy="204" rx="96" ry="11" fill="var(--ink)" opacity=".1" stroke="none" />
      <path d="M62 142Q61 83 130 84Q199 83 198 142L194 183Q189 202 130 202T66 183Z" />
      <g class="friend-head">
        <path d="M49 102C49 52 83 20 130 20S211 52 211 102C211 144 176 159 130 159S49 144 49 102Z" />
        <g class="friend-face">
          <g fill="white" stroke-width="4">
            <circle cx="99" cy="85" r="26" /><circle cx="161" cy="85" r="26" />
          </g>
          <g class="friend-gaze" fill="var(--ink)" stroke="none">
            <circle cx="105" cy="96" r="13" /><circle cx="155" cy="96" r="13" />
            <g fill="white"><circle cx="109" cy="91" r="4" /><circle cx="159" cy="91" r="4" /></g>
          </g>
          <g class="friend-sad" fill="none" stroke-width="4">
            <path d="M77 56Q91 56 98 46M183 56Q169 56 162 46M121 121Q130 113 139 121" />
            <path d="M67 101q-10 14 2 14q11-2-2-14Z" fill="white" stroke-width="3" />
          </g>
          <g class="friend-smile">
            <path d="M107 114Q130 120 153 111C152 144 112 147 107 114Z" fill="white" stroke-width="4" />
            <g fill="var(--pink)" stroke="none"><ellipse cx="78" cy="113" rx="10" ry="5" /><ellipse cx="182" cy="113" rx="10" ry="5" /></g>
          </g>
        </g>
      </g>
      <g id="friend-knee">
        <path d="M124 191C127 162 116 144 97 144C77 144 68 168 76 188Q86 209 124 191Z" />
        <path d="M80 204C63 193 68 176 82 175C98 174 115 193 106 202Q98 211 80 204Z" />
        <path class="friend-arm" d="M56 149C39 168 55 184 78 178L108 169C124 164 118 142 103 145L72 153" />
      </g>
      <use href="#friend-knee" transform="translate(260 0) scale(-1 1)" />
      <g class="friend-sad" fill="none" stroke-width="4"><path d="M38 64l4 14M27 71l5 13M18 81l5 10" /></g>
      <g class="friend-joy" fill="var(--sun)" stroke-width="4">
        <path d="M211 13Q213 32 231 34Q213 36 211 54Q209 36 191 34Q209 32 211 13ZM44 64Q45 76 58 78Q45 79 44 92Q42 79 30 78Q42 76 44 64Z" />
        <path d="M225 65l12-6M226 79l12 3" />
      </g>
    </svg>
    <p>아직 친구가 없어요.<br><span>첫 친구를 추가해보세요.</span></p>
  </div>
</template>
