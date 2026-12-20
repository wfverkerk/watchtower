<script setup lang="ts">
import { statKeys, type PlayerStatKey, type PlayerStats } from '../../domain/statistics'
import type { StatisticsMatch, StatisticsPlayer } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppCard from '../../ui/AppCard.vue'
import StatisticsMetricGrid from './StatisticsMetricGrid.vue'

type GameStats = { match: StatisticsMatch; stats: PlayerStats }

defineProps<{
  roster: StatisticsPlayer[]
  selectedPlayerId: string
  selectedPlayer?: StatisticsPlayer
  playerGames: GameStats[]
  totals: PlayerStats
  trend: GameStats[]
  trendCount: number
  selectedMetric: PlayerStatKey
  trendPoints: string
  matchLabel: (match: StatisticsMatch) => string
  displayPlayer: (player: StatisticsPlayer) => string
}>()

const emit = defineEmits<{
  'update:selectedPlayerId': [value: string]
  'update:trendCount': [value: number]
  'update:selectedMetric': [value: PlayerStatKey]
}>()
const { t } = useLocale()
</script>

<template>
  <AppCard :title="t('statistics.players')">
    <p v-if="!roster.length" class="statistics-hint">{{ t('statistics.emptyRoster') }}</p>
    <label v-else class="match-sync-field"
      >{{ t('statistics.player') }}
      <select
        :value="selectedPlayerId"
        @change="emit('update:selectedPlayerId', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="player in roster" :key="player.id" :value="player.id">
          {{ displayPlayer(player) }} · #{{ player.jerseyNumber }}
        </option>
      </select>
    </label>
    <template v-if="selectedPlayer">
      <h3 class="my-2.5 mt-5 text-sm">{{ t('statistics.lifetime', { count: playerGames.length }) }}</h3>
      <StatisticsMetricGrid
        :items="statKeys.map((key) => ({ key, value: totals[key], label: t(`statistics.metric.${key}`) }))"
      />
      <h3 class="my-2.5 mt-5 text-sm">{{ t('statistics.trends') }}</h3>
      <label class="match-sync-field"
        >{{ t('statistics.trendCount') }}
        <select
          :value="trendCount"
          @change="emit('update:trendCount', Number(($event.target as HTMLSelectElement).value))"
        >
          <option :value="5">5</option>
          <option :value="10">10</option>
          <option :value="20">20</option>
          <option :value="Number.MAX_SAFE_INTEGER">{{ t('statistics.allMatches') }}</option>
        </select>
      </label>
      <label class="match-sync-field"
        >{{ t('statistics.metricLabel') }}
        <select
          :value="selectedMetric"
          @change="emit('update:selectedMetric', ($event.target as HTMLSelectElement).value as PlayerStatKey)"
        >
          <option v-for="key in statKeys" :key="key" :value="key">{{ t(`statistics.metric.${key}`) }}</option>
        </select>
      </label>
      <p v-if="!trend.length" class="statistics-hint">{{ t('statistics.noGames') }}</p>
      <template v-else>
        <svg
          class="statistics-chart mt-3 h-35 w-full overflow-visible text-orange"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            :points="trendPoints"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
          />
          <circle
            v-for="(point, index) in trendPoints.split(' ')"
            :key="index"
            :cx="point.split(',')[0]"
            :cy="point.split(',')[1]"
            r="1.5"
          />
        </svg>
        <ol class="statistics-trend-values pl-5 text-xs leading-[1.7]">
          <li v-for="item in trend" :key="item.match.id">
            {{ matchLabel(item.match) }}: {{ item.stats[selectedMetric] }}
          </li>
        </ol>
      </template>
      <h3 class="my-2.5 mt-5 text-sm">{{ t('statistics.perMatch') }}</h3>
      <article
        v-for="item in playerGames"
        :key="item.match.id"
        class="border-t border-line py-3.5 [&_.statistics-metrics]:mt-2.5"
      >
        <strong>{{ matchLabel(item.match) }}</strong>
        <StatisticsMetricGrid
          :items="statKeys.map((key) => ({ key, value: item.stats[key], label: t(`statistics.metric.${key}`) }))"
        />
      </article>
    </template>
  </AppCard>
</template>
