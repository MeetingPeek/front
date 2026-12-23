// 캔버스 도구 목록. 툴바 버튼, 단축키, 도움말이 모두 이 목록을 씁니다.
// once: 하나 만들면 선택 도구로 돌아간다. 펜과 지우개는 이어서 쓰는 도구라 그대로 둔다.
// 아이콘 경로는 prototype-site/data.js에서 옮겼고, 사각형, 원, 마름모, 화살표는 같은 선 굵기로 새로 그렸습니다.
export const TOOLS = [
  { id: 'select', label: '선택', key: 'V', icon: 'M4 3l16 10-7 1-3 7z' },
  { id: 'memo', label: '메모', key: 'M', once: true, icon: 'M4 4h16v11l-5 5H4z M15 20v-5h5' },
  { id: 'text', label: '텍스트', key: 'T', once: true, icon: 'M4 7V4h16v3M12 4v16M8 20h8' },
  { id: 'table', label: '표', key: 'G', once: true, icon: 'M4 5h16v14H4zM4 10h16M4 14h16M10 5v14M15 5v14' },
  { id: 'rect', label: '사각형', key: 'R', once: true, icon: 'M4 6h16v12H4z' },
  { id: 'ellipse', label: '원', key: 'O', once: true, icon: 'M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z' },
  { id: 'diamond', label: '마름모', key: 'D', once: true, icon: 'M12 3l9 9-9 9-9-9z' },
  { id: 'arrow', label: '화살표', key: 'A', once: true, icon: 'M5 19L19 5M10 5h9v9' },
  { id: 'pen', label: '펜', key: 'P', icon: 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4' },
  { id: 'eraser', label: '지우개', key: 'E', icon: 'M7 21l-4-4a2 2 0 0 1 0-3L14 3a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3L10 21H7ZM7 10l7 7M10 21h11' },
]

export const TOOL_BY_KEY = Object.fromEntries(TOOLS.map(t => [t.key.toLowerCase(), t.id]))

// 하나 만들고 돌아가는 도구만 고정할 수 있다.
export const canLock = id => TOOLS.some(t => t.id === id && t.once)
// 요소를 하나 만든 뒤의 도구. 고정했으면 이어서 만든다.
export const toolAfterCreate = (id, locked) => (canLock(id) && !locked ? 'select' : id)
