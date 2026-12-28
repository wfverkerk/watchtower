<script setup lang="ts">
import { statKeys, type PlayerStats } from '../../domain/statistics'
import type { StatisticsMatch, StatisticsPlayer } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppButton from '../../ui/AppButton.vue'
import AppCard from '../../ui/AppCard.vue'
import StatisticsMetricGrid from './StatisticsMetricGrid.vue'

type GameStats = { match: StatisticsMatch; stats: PlayerStats }
type PlayerSummary = {
  player: StatisticsPlayer
  games: number
  totals: PlayerStats
}

defineProps<{
  roster: StatisticsPlayer[]
  summaries: PlayerSummary[]
  matchCount: number
  selectedPlayerId: string
  selectedPlayer?: StatisticsPlayer
  playerGames: GameStats[]
  totals: PlayerStats
  matchLabel: (match: StatisticsMatch) => string
  displayPlayer: (player: StatisticsPlayer) => string
}>()

const emit = defineEmits<{
  'update:selectedPlayerId': [value: string]
  openMatch: [match: StatisticsMatch, localPlayerId: string]
}>()
const { t } = useLocale()

function playerLabel(player: StatisticsPlayer, display: (player: StatisticsPlayer) => string) {
  return player.name ? `${display(player)} · #${player.jerseyNumber}` : display(player)
}
</script>

<template>
  <AppCard :title="t('statistics.players')">
    <p v-if="!roster.length" class="statistics-hint">{{ t('statistics.emptyRoster') }}</p>
    <template v-else>
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">{{ t('statistics.teamOverview') }}</h3>
        <p class="statistics-hint">{{ t('statistics.officialGames', { count: matchCount }) }}</p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-180 border-collapse text-left text-sm">
          <thead>
            <tr class="border-b border-line text-xs text-muted">
              <th class="p-2">{{ t('statistics.player') }}</th>
              <th v-for="key in statKeys" :key="key" class="p-2 text-right">
                {{ t(`statistics.metric.${key}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="summary in summaries"
              :key="summary.player.id"
              class="border-b border-line last:border-b-0"
              :class="{ 'bg-page': selectedPlayerId === summary.player.id }"
            >
              <th class="p-2 font-normal">
                <button
                  class="text-left font-semibold text-orange underline-offset-4 hover:underline"
                  type="button"
                  @click="emit('update:selectedPlayerId', summary.player.id)"
                >
                  {{ playerLabel(summary.player, displayPlayer) }}
                </button>
                <span class="mt-0.5 block text-xs text-muted">
                  {{ t('statistics.gamesPlayed', { count: summary.games }) }}
                </span>
              </th>
              <td v-for="key in statKeys" :key="key" class="p-2 text-right tabular-nums">
                {{ summary.totals[key] }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <template v-if="selectedPlayer">
      <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <h3 class="text-sm font-semibold">
          {{ playerLabel(selectedPlayer, displayPlayer) }} ·
          {{ t('statistics.lifetime', { count: playerGames.length }) }}
        </h3>
        <AppButton @click="emit('update:selectedPlayerId', '')">{{ t('statistics.teamOverview') }}</AppButton>
      </div>
      <StatisticsMetricGrid
        :items="statKeys.map((key) => ({ key, value: totals[key], label: t(`statistics.metric.${key}`) }))"
      />
      <h3 class="my-2.5 mt-5 text-sm">{{ t('statistics.perMatch') }}</h3>
      <p v-if="!playerGames.length" class="statistics-hint">{{ t('statistics.noGames') }}</p>
      <article
        v-for="item in playerGames"
        :key="item.match.id"
        class="border-t border-line py-3.5 [&_.statistics-metrics]:mt-2.5"
      >
        <button
          type="button"
          class="text-left font-semibold text-orange underline-offset-4 hover:underline"
          @click="
            emit(
              'openMatch',
              item.match,
              item.match.game.players.find(
                (player) =>
                  player.teamId === item.match.game.teams[0]?.id &&
                  (item.match.links[player.id] ?? `home-${selectedPlayerId}`) === selectedPlayerId,
              )?.id ?? '',
            )
          "
        >
          {{ matchLabel(item.match) }} →
        </button>
        <StatisticsMetricGrid
          :items="statKeys.map((key) => ({ key, value: item.stats[key], label: t(`statistics.metric.${key}`) }))"
        />
      </article>
    </template>
  </AppCard>
</template>
