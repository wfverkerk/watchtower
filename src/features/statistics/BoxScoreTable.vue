<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { PlayerBoxScore } from '../../domain/statistics'
import { useLocale } from '../../i18n/useLocale'

type BoxScoreRow = {
  id: string
  name: string
  jerseyNumber: string
  stats: PlayerBoxScore
  plusMinus: number | null
}

type Column = {
  label: string
  value: (stats: PlayerBoxScore) => number | string
  leading?: boolean
}

const props = defineProps<{
  title: string
  rows: BoxScoreRow[]
  selectedId?: string
  totals?: { stats: PlayerBoxScore; plusMinus: number | null }
  meta?: string
  infoLabel: string
}>()
const emit = defineEmits<{ select: [id: string] }>()
const { t } = useLocale()
const viewport = ref<HTMLElement | null>(null)
let resizeObserver: ResizeObserver | null = null

const splitPercentage = (made: number, attempted: number) => (attempted ? (made * 100) / attempted : 0).toFixed(1)
const columns: Column[] = [
  { label: 'FGM', value: (stats) => stats.fieldGoals.made },
  { label: 'FGA', value: (stats) => stats.fieldGoals.attempted },
  { label: 'FG%', value: (stats) => splitPercentage(stats.fieldGoals.made, stats.fieldGoals.attempted) },
  { label: '3PM', value: (stats) => stats.threePointers.made },
  { label: '3PA', value: (stats) => stats.threePointers.attempted },
  {
    label: '3P%',
    value: (stats) => splitPercentage(stats.threePointers.made, stats.threePointers.attempted),
  },
  { label: 'FTM', value: (stats) => stats.freeThrows.made },
  { label: 'FTA', value: (stats) => stats.freeThrows.attempted },
  { label: 'FT%', value: (stats) => splitPercentage(stats.freeThrows.made, stats.freeThrows.attempted) },
  { label: 'OREB', value: (stats) => stats.offensiveRebounds },
  { label: 'DREB', value: (stats) => stats.defensiveRebounds },
  { label: 'REB', value: (stats) => stats.rebounds },
  { label: 'AST', value: (stats) => stats.assists },
  { label: 'STL', value: (stats) => stats.steals },
  { label: 'BLK', value: (stats) => stats.blocks },
  { label: 'TO', value: (stats) => stats.turnovers },
  { label: 'PF', value: (stats) => stats.fouls },
  { label: 'PTS', value: (stats) => stats.points, leading: true },
]

function plusMinusLabel(value: number | null) {
  if (value === null) return '—'
  return value > 0 ? `+${value}` : String(value)
}

function updateScrollEdges() {
  const element = viewport.value
  if (!element) return
  element.classList.toggle('can-scroll-right', element.scrollLeft + element.clientWidth < element.scrollWidth - 1)
  element.classList.toggle('is-scrolled-right', element.scrollLeft > 1)
}

onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !viewport.value) return
  resizeObserver = new ResizeObserver(updateScrollEdges)
  resizeObserver.observe(viewport.value)
  updateScrollEdges()
})
onUnmounted(() => resizeObserver?.disconnect())
watch(
  () => props.rows,
  async () => {
    await nextTick()
    updateScrollEdges()
  },
)
</script>

<template>
  <section class="report-box-score-shell">
    <div class="report-box-score-heading">
      <span>{{ title }}</span>
      <button type="button" class="report-stat-info" :aria-label="infoLabel" :title="infoLabel">i</button>
      <small v-if="meta">{{ meta }}</small>
    </div>
    <div ref="viewport" class="report-table-wrap" @scroll="updateScrollEdges">
      <table class="report-box-score" :aria-label="title">
        <thead>
          <tr>
            <th>{{ t('statistics.player') }}</th>
            <th v-for="column in columns" :key="column.label">{{ column.label }}</th>
            <th>+/-</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" :data-selected="selectedId === row.id" @click="emit('select', row.id)">
            <th scope="row">
              <button type="button" class="report-player-select" @click.stop="emit('select', row.id)">
                <span class="report-jersey">{{ row.jerseyNumber || '—' }}</span>
                {{ row.name }}
              </button>
            </th>
            <td v-for="column in columns" :key="column.label" :class="{ 'report-leading': column.leading }">
              {{ column.value(row.stats) }}
            </td>
            <td :title="row.plusMinus === null ? t('report.plusMinusUnavailable') : undefined">
              {{ plusMinusLabel(row.plusMinus) }}
            </td>
          </tr>
        </tbody>
        <tfoot v-if="totals">
          <tr>
            <th scope="row">{{ t('statistics.team') }}</th>
            <td v-for="column in columns" :key="column.label">{{ column.value(totals.stats) }}</td>
            <td>{{ plusMinusLabel(totals.plusMinus) }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
