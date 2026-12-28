<script setup lang="ts">
import type { ScheduleGame } from '../../domain/schedule'
import type { MatchSession } from '../../services/sharedMatch'
import ScheduleDayList from '../schedule/ScheduleDayList.vue'
import ScheduleGameCard from '../schedule/ScheduleGameCard.vue'
import { useLocale } from '../../i18n/useLocale'
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    days: { date: string; games: ScheduleGame[] }[]
    sessionForGame: (game: ScheduleGame) => MatchSession | undefined
    collapsible?: boolean
  }>(),
  {
    collapsible: true,
  },
)

const emit = defineEmits<{ openStatistics: [game: ScheduleGame, session: MatchSession] }>()
const { t, locale } = useLocale()
const watchtowerOnly = ref(false)
const visibleDays = computed(() =>
  watchtowerOnly.value
    ? props.days
        .map((day) => ({
          ...day,
          games: day.games.filter((game) => props.sessionForGame(game)?.status === 'final'),
        }))
        .filter((day) => day.games.length)
    : props.days,
)

function formatDay(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function loggingStartedLabel(session: MatchSession | undefined) {
  return session?.loggingStartedAt
    ? t('sessions.loggingStarted', {
        date: new Date(session.loggingStartedAt).toLocaleString(locale.value, {
          dateStyle: 'long',
          timeStyle: 'medium',
        }),
      })
    : undefined
}

function openStatistics(game: ScheduleGame, session: MatchSession | undefined) {
  if (session?.status === 'final') emit('openStatistics', game, session)
}
</script>

<template>
  <ScheduleDayList
    class="statistics-results-list"
    :title="t('sessions.historyTitle')"
    :days="visibleDays"
    :empty="watchtowerOnly ? t('sessions.watchtowerStatisticsOnlyEmpty') : t('sessions.historyEmpty')"
    :format-day="formatDay"
    :expanded="(_date, index) => index < 2"
    :collapsible="collapsible"
  >
    <template #header>
      <button
        type="button"
        class="results-statistics-toggle"
        role="switch"
        :aria-checked="watchtowerOnly"
        @click="watchtowerOnly = !watchtowerOnly"
      >
        <span>{{ t('sessions.watchtowerStatisticsOnly') }}</span>
        <span class="results-statistics-toggle-track" aria-hidden="true">
          <span class="results-statistics-toggle-thumb"></span>
        </span>
      </button>
    </template>
    <template #game="{ game }">
      <ScheduleGameCard
        :game="game"
        mode="history"
        :time-title="loggingStartedLabel(sessionForGame(game))"
        :clickable="sessionForGame(game)?.status === 'final'"
        data-usage-screen="statistics"
        data-usage-action="match_statistics_open"
        @select="openStatistics(game, sessionForGame(game))"
      >
        <span
          v-if="sessionForGame(game)?.status === 'final'"
          class="stats-label has-stats justify-self-start rounded-full border-0 bg-[#d5e8d4] px-2.5 py-0.5 text-xs font-bold text-[#1f5a1a]"
        >
          {{ t('sessions.watchtowerVersion') }}
        </span>
        <span
          v-else
          class="stats-label justify-self-start rounded-full px-2.5 py-0.5 text-xs font-bold"
          :class="game.hasStats ? 'has-stats bg-[#d5e8d4] text-[#1f5a1a]' : 'no-stats bg-line text-inherit'"
        >
          {{ game.hasStats ? t('sessions.withStats') : t('sessions.withoutStats') }}
        </span>
      </ScheduleGameCard>
    </template>
  </ScheduleDayList>
</template>
