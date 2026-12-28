<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import {
  effectiveFieldGoalPercentage,
  shootingBenchmarkLevel,
  trueShootingPercentage,
  type PlayerBoxScore,
  type ShootingBenchmark,
} from '../../domain/statistics'
import { useLocale } from '../../i18n/useLocale'

type BoxScoreRow = {
  id: string
  name: string
  jerseyNumber: string
  stats: PlayerBoxScore
  plusMinus: number | null
}

type RecentResult = {
  code: 'W' | 'D' | 'L'
  label: string
  result: 'win' | 'draw' | 'loss'
  match: {
    homeTeam: string
    awayTeam: string
    homeScore: number
    awayScore: number
    homeClub?: string | null
    awayClub?: string | null
  }
}

type Column = {
  label: string
  description: string
  value: (stats: PlayerBoxScore) => number | string
  benchmark?: ShootingBenchmark
  leading?: boolean
}

const props = withDefaults(
  defineProps<{
    title: string
    rows: BoxScoreRow[]
    selectedId?: string
    selectable?: boolean
    recentForm?: RecentResult[]
    totals?: { stats: PlayerBoxScore; plusMinus: number | null }
    meta?: string
    actionLabel?: string
    actionBusy?: boolean
    infoLabel: string
  }>(),
  {
    selectable: true,
    selectedId: '',
    totals: undefined,
    meta: '',
    actionLabel: '',
    actionBusy: false,
  },
)
const emit = defineEmits<{ select: [id: string]; export: [] }>()
const { t } = useLocale()
const viewport = ref<HTMLElement | null>(null)
const infoHovered = ref(false)
const infoFocused = ref(false)
const infoPinned = ref(false)
const infoVisible = computed(() => infoHovered.value || infoFocused.value || infoPinned.value)
const infoId = useId()
const formTooltipPrefix = useId()
const activeHeaderTooltip = ref('')
const pinnedHeaderTooltip = ref('')
const headerTooltipPrefix = useId()
let resizeObserver: ResizeObserver | null = null

const splitPercentage = (made: number, attempted: number) => (attempted ? (made * 100) / attempted : 0).toFixed(1)
const columns: Column[] = [
  { label: 'FGM', description: 'Field Goals Made', value: (stats) => stats.fieldGoals.made },
  { label: 'FGA', description: 'Field Goals Attempted', value: (stats) => stats.fieldGoals.attempted },
  {
    label: 'FG%',
    description: 'Field Goal Percentage',
    value: (stats) => splitPercentage(stats.fieldGoals.made, stats.fieldGoals.attempted),
  },
  {
    label: '2P%',
    description: 'Two-Point Field Goal Percentage',
    value: (stats) => splitPercentage(stats.twoPointers.made, stats.twoPointers.attempted),
    benchmark: 'twoPoint',
  },
  { label: '3PM', description: 'Three-Point Field Goals Made', value: (stats) => stats.threePointers.made },
  { label: '3PA', description: 'Three-Point Field Goals Attempted', value: (stats) => stats.threePointers.attempted },
  {
    label: '3P%',
    description: 'Three-Point Field Goal Percentage',
    value: (stats) => splitPercentage(stats.threePointers.made, stats.threePointers.attempted),
    benchmark: 'threePoint',
  },
  {
    label: 'eFG%',
    description: 'Effective Field Goal Percentage',
    value: (stats) => effectiveFieldGoalPercentage(stats).toFixed(1),
  },
  { label: 'FTM', description: 'Free Throws Made', value: (stats) => stats.freeThrows.made },
  { label: 'FTA', description: 'Free Throws Attempted', value: (stats) => stats.freeThrows.attempted },
  {
    label: 'FT%',
    description: 'Free Throw Percentage',
    value: (stats) => splitPercentage(stats.freeThrows.made, stats.freeThrows.attempted),
    benchmark: 'freeThrow',
  },
  {
    label: 'TS%',
    description: 'True Shooting Percentage',
    value: (stats) => trueShootingPercentage(stats).toFixed(1),
  },
  { label: 'OREB', description: 'Offensive Rebounds', value: (stats) => stats.offensiveRebounds },
  { label: 'DREB', description: 'Defensive Rebounds', value: (stats) => stats.defensiveRebounds },
  { label: 'REB', description: 'Total Rebounds', value: (stats) => stats.rebounds },
  { label: 'AST', description: 'Assists', value: (stats) => stats.assists },
  { label: 'STL', description: 'Steals', value: (stats) => stats.steals },
  { label: 'BLK', description: 'Blocks', value: (stats) => stats.blocks },
  { label: 'TO', description: 'Turnovers', value: (stats) => stats.turnovers },
  { label: 'PF', description: 'Personal Fouls', value: (stats) => stats.fouls },
  { label: 'PTS', description: 'Points', value: (stats) => stats.points, leading: true },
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

function closeInfo() {
  infoHovered.value = false
  infoFocused.value = false
  infoPinned.value = false
}

function toggleInfo() {
  if (infoPinned.value) closeInfo()
  else infoPinned.value = true
}

function showHeaderTooltip(key: string) {
  activeHeaderTooltip.value = key
}

function hideHeaderTooltip(key: string) {
  if (pinnedHeaderTooltip.value !== key && activeHeaderTooltip.value === key) activeHeaderTooltip.value = ''
}

function toggleHeaderTooltip(key: string) {
  pinnedHeaderTooltip.value = pinnedHeaderTooltip.value === key ? '' : key
  activeHeaderTooltip.value = pinnedHeaderTooltip.value
}

function closeHeaderTooltip() {
  activeHeaderTooltip.value = ''
  pinnedHeaderTooltip.value = ''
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
      <span class="report-stat-info-wrap">
        <button
          type="button"
          class="report-stat-info"
          :aria-label="infoLabel"
          :aria-describedby="infoVisible ? infoId : undefined"
          :aria-expanded="infoVisible"
          @click="toggleInfo"
          @mouseenter="infoHovered = true"
          @mouseleave="infoHovered = false"
          @focus="infoFocused = true"
          @blur="infoFocused = false"
          @keydown.esc.stop="closeInfo"
        >
          i
        </button>
        <span v-if="infoVisible" :id="infoId" class="report-stat-tooltip" role="tooltip">{{ infoLabel }}</span>
      </span>
      <span v-if="recentForm?.length" class="report-recent-form" :aria-label="t('statistics.recentForm')">
        <span
          v-for="(item, index) in recentForm"
          :key="`${item.result}-${index}`"
          class="report-recent-result"
          :data-result="item.result"
        >
          <button
            type="button"
            class="report-recent-button"
            :aria-label="`${item.label}: ${item.match.homeClub ? `${item.match.homeClub} ` : ''}${item.match.homeTeam} - ${item.match.awayClub ? `${item.match.awayClub} ` : ''}${item.match.awayTeam}: ${item.match.homeScore} - ${item.match.awayScore}`"
            :aria-describedby="`${formTooltipPrefix}-${index}`"
          >
            <span aria-hidden="true">{{ item.code }}</span>
          </button>
          <span :id="`${formTooltipPrefix}-${index}`" class="report-recent-tooltip" role="tooltip">
            <span class="report-recent-team">
              <strong v-if="item.match.homeClub">{{ item.match.homeClub }}</strong>
              <span>{{ item.match.homeTeam }}</span>
            </span>
            <span class="report-recent-score">
              <strong v-if="item.match.homeScore > item.match.awayScore">{{ item.match.homeScore }}</strong>
              <span v-else>{{ item.match.homeScore }}</span>
              <span aria-hidden="true">-</span>
              <strong v-if="item.match.awayScore > item.match.homeScore">{{ item.match.awayScore }}</strong>
              <span v-else>{{ item.match.awayScore }}</span>
            </span>
            <span class="report-recent-team">
              <strong v-if="item.match.awayClub">{{ item.match.awayClub }}</strong>
              <span>{{ item.match.awayTeam }}</span>
            </span>
          </span>
        </span>
      </span>
      <button v-if="actionLabel" type="button" class="report-export" :disabled="actionBusy" @click="emit('export')">
        {{ actionLabel }}
      </button>
      <small v-else-if="meta">{{ meta }}</small>
    </div>
    <div ref="viewport" class="report-table-wrap" @scroll="updateScrollEdges">
      <table class="report-box-score" :aria-label="title">
        <thead>
          <tr>
            <th>
              <button
                type="button"
                class="report-column-help"
                :aria-describedby="activeHeaderTooltip === 'player' ? `${headerTooltipPrefix}-player` : undefined"
                :aria-expanded="activeHeaderTooltip === 'player'"
                @mouseenter="showHeaderTooltip('player')"
                @mouseleave="hideHeaderTooltip('player')"
                @focus="showHeaderTooltip('player')"
                @blur="hideHeaderTooltip('player')"
                @click="toggleHeaderTooltip('player')"
                @keydown.esc.stop="closeHeaderTooltip"
              >
                {{ t('statistics.player') }}
              </button>
              <span
                v-if="activeHeaderTooltip === 'player'"
                :id="`${headerTooltipPrefix}-player`"
                class="report-column-tooltip"
                role="tooltip"
                >{{ t('statistics.player') }}</span
              >
            </th>
            <th v-for="(column, index) in columns" :key="column.label">
              <button
                type="button"
                class="report-column-help"
                :aria-describedby="activeHeaderTooltip === column.label ? `${headerTooltipPrefix}-${index}` : undefined"
                :aria-expanded="activeHeaderTooltip === column.label"
                @mouseenter="showHeaderTooltip(column.label)"
                @mouseleave="hideHeaderTooltip(column.label)"
                @focus="showHeaderTooltip(column.label)"
                @blur="hideHeaderTooltip(column.label)"
                @click="toggleHeaderTooltip(column.label)"
                @keydown.esc.stop="closeHeaderTooltip"
              >
                {{ column.label }}
              </button>
              <span
                v-if="activeHeaderTooltip === column.label"
                :id="`${headerTooltipPrefix}-${index}`"
                class="report-column-tooltip"
                role="tooltip"
                >{{ column.description }}</span
              >
            </th>
            <th>
              <button
                type="button"
                class="report-column-help"
                :aria-describedby="
                  activeHeaderTooltip === 'plus-minus' ? `${headerTooltipPrefix}-plus-minus` : undefined
                "
                :aria-expanded="activeHeaderTooltip === 'plus-minus'"
                @mouseenter="showHeaderTooltip('plus-minus')"
                @mouseleave="hideHeaderTooltip('plus-minus')"
                @focus="showHeaderTooltip('plus-minus')"
                @blur="hideHeaderTooltip('plus-minus')"
                @click="toggleHeaderTooltip('plus-minus')"
                @keydown.esc.stop="closeHeaderTooltip"
              >
                +/-
              </button>
              <span
                v-if="activeHeaderTooltip === 'plus-minus'"
                :id="`${headerTooltipPrefix}-plus-minus`"
                class="report-column-tooltip"
                role="tooltip"
                >Plus/Minus</span
              >
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.id"
            :data-selected="selectable && selectedId === row.id"
            :class="{ 'is-selectable': selectable }"
            @click="selectable && emit('select', row.id)"
          >
            <th scope="row">
              <button
                v-if="selectable"
                type="button"
                class="report-player-select"
                :aria-pressed="selectedId === row.id"
                @click.stop="emit('select', row.id)"
              >
                <span class="report-jersey">{{ row.jerseyNumber || '—' }}</span>
                {{ row.name }}
              </button>
              <span v-else class="report-player-select is-static">
                <span class="report-jersey">{{ row.jerseyNumber || '—' }}</span>
                {{ row.name }}
              </span>
            </th>
            <td v-for="column in columns" :key="column.label" :class="{ 'report-leading': column.leading }">
              <span
                v-if="column.benchmark"
                :data-benchmark-level="shootingBenchmarkLevel(Number(column.value(row.stats)), column.benchmark)"
                class="report-shooting-percentage"
              >
                {{ column.value(row.stats) }}
              </span>
              <template v-else>{{ column.value(row.stats) }}</template>
            </td>
            <td :title="row.plusMinus === null ? t('report.plusMinusUnavailable') : undefined">
              {{ plusMinusLabel(row.plusMinus) }}
            </td>
          </tr>
        </tbody>
        <tfoot v-if="totals">
          <tr>
            <th scope="row">{{ t('statistics.team') }}</th>
            <td v-for="column in columns" :key="column.label">
              <span
                v-if="column.benchmark"
                :data-benchmark-level="shootingBenchmarkLevel(Number(column.value(totals.stats)), column.benchmark)"
                class="report-shooting-percentage"
              >
                {{ column.value(totals.stats) }}
              </span>
              <template v-else>{{ column.value(totals.stats) }}</template>
            </td>
            <td>{{ plusMinusLabel(totals.plusMinus) }}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
