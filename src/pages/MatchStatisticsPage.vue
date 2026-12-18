<script setup lang="ts">
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import { useLocale } from '../i18n/useLocale'
import AppButton from '../ui/AppButton.vue'
import AppCard from '../ui/AppCard.vue'
import PageHeader from '../ui/PageHeader.vue'

defineProps<{
  game: ScheduleGame
  session: MatchSession
}>()
const emit = defineEmits<{ close: [] }>()
const { t, locale } = useLocale()

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}
</script>

<template>
  <section class="statistics-page" :data-match-id="session.id">
    <PageHeader :eyebrow="t('sessions.watchtowerVersion')" :title="`${game.homeTeam} – ${game.awayTeam}`">
      <AppButton @click="emit('close')">{{ t('sessions.backToHistory') }}</AppButton>
    </PageHeader>
    <AppCard :title="t('sessions.matchStatisticsTitle')">
      <p class="statistics-hint">
        {{ formatDate(game.date) }} · {{ game.startTime }}<template v-if="game.venue"> · {{ game.venue }}</template>
      </p>
      <p class="statistics-hint">{{ t('sessions.matchStatisticsPending') }}</p>
    </AppCard>
  </section>
</template>
