<script setup>
// 캔버스 요소 하나의 모습. 편집 화면과 복기 화면이 같은 모양으로 그리도록 한곳에 둔다.
import { computed } from 'vue'
import { pathData } from './ops.js'
import { COLORS } from './schema.js'
import { arrowHead, boxStyle, diamondPoints, isWriting } from './render.js'
import { trackSizes } from './tableLayout.js'

const props = defineProps({
  el: { type: Object, required: true },
})
const tableTracks = computed(() => {
  const { columnWidths, rowHeights, cells } = props.el
  return { columns: trackSizes(columnWidths, cells[0].length, 100), rows: trackSizes(rowHeights, cells.length, 100) }
})
</script>

<template>
  <div :data-id="el.id" :class="['el', el.type]" :style="boxStyle(el)">
    <template v-if="isWriting(el)">{{ el.text }}</template>
    <table v-else-if="el.type === 'table'" class="canvas-grid" aria-label="표">
      <colgroup>
        <col v-for="(width, c) in tableTracks.columns" :key="c" :style="{ width: width + '%' }">
      </colgroup>
      <tbody>
        <tr v-for="(row, r) in el.cells" :key="r" :style="{ height: tableTracks.rows[r] + '%' }">
          <td v-for="(cell, c) in row" :key="c" :data-row="r" :data-column="c" :title="cell"><span>{{ cell }}</span></td>
        </tr>
      </tbody>
    </table>
    <svg v-else :width="Math.max(el.width, 1)" :height="Math.max(el.height, 1)">
      <rect v-if="el.type === 'rect'" class="shape" :style="{ fill: COLORS[el.fill] }" :width="el.width" :height="el.height" rx="10" />
      <ellipse
        v-else-if="el.type === 'ellipse'"
        class="shape"
        :style="{ fill: COLORS[el.fill] }"
        :cx="el.width / 2"
        :cy="el.height / 2"
        :rx="el.width / 2"
        :ry="el.height / 2"
      />
      <polygon v-else-if="el.type === 'diamond'" class="shape" :style="{ fill: COLORS[el.fill] }" :points="diamondPoints({ width: el.width, height: el.height })" />
      <template v-else>
        <path class="ink" :d="pathData(el.points)" />
        <path v-if="el.type === 'arrow'" class="ink" :d="arrowHead(el.points)" />
        <path class="hit" :d="pathData(el.points)" />
      </template>
    </svg>
  </div>
</template>
