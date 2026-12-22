import { TABLE_CELL_MIN } from './schema.js'

export const sumTracks = tracks => tracks.reduce((sum, value) => sum + value, 0)

// 전체 표를 확대·축소해도 행과 열의 비율을 유지한다. 기존 표는 균등하게 나눈다.
export function trackSizes(tracks, count, total) {
  if (tracks?.length !== count) return Array(count).fill(total / count)
  const sum = sumTracks(tracks)
  return tracks.map(size => total * (size / sum))
}

export function editorTracks(table) {
  return {
    columnWidths: trackSizes(table.columnWidths, table.cells[0].length, table.width)
      .map(size => Math.max(TABLE_CELL_MIN.width, Math.round(size))),
    rowHeights: trackSizes(table.rowHeights, table.cells.length, table.height)
      .map(size => Math.max(TABLE_CELL_MIN.height, Math.round(size))),
  }
}

function move(items, from, to) {
  const [item] = items.splice(from, 1)
  items.splice(to, 0, item)
}

export function moveTableTrack(layout, axis, from, to) {
  if (axis === 'row') {
    move(layout.cells, from, to)
    move(layout.rowHeights, from, to)
  } else {
    layout.cells.forEach(row => move(row, from, to))
    move(layout.columnWidths, from, to)
  }
}

export function tableChanges(original, target, layout) {
  const changes = {}
  if (JSON.stringify(target.cells) !== JSON.stringify(layout.cells)) changes.cells = layout.cells
  const initial = editorTracks(original)
  for (const [key, box] of [['columnWidths', 'width'], ['rowHeights', 'height']]) {
    if (JSON.stringify(initial[key]) === JSON.stringify(layout[key])) continue
    changes[key] = layout[key]
    const size = target[box] + sumTracks(layout[key]) - sumTracks(initial[key])
    if (size !== target[box]) changes[box] = Math.max(size, layout[key].length * TABLE_CELL_MIN[box])
  }
  return changes
}
