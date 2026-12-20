<script setup lang="ts">
import type { ScheduleGame } from '../../domain/schedule'
import AppCard from '../../ui/AppCard.vue'

withDefaults(
  defineProps<{
    title: string
    days: { date: string; games: ScheduleGame[] }[]
    empty: string
    formatDay: (date: string) => string
    expanded?: (date: string, index: number) => boolean
  }>(),
  {
    expanded: () => false,
  },
)
</script>

<template>
  <section class="schedule-list-section grid gap-2">
    <h2 class="text-xl">{{ title }}</h2>
    <AppCard class="schedule-list-card">
      <p v-if="!days.length" class="statistics-hint">{{ empty }}</p>
      <details
        v-for="(day, index) in days"
        :key="day.date"
        class="history-day border-t border-line py-2"
        :open="expanded(day.date, index)"
      >
        <summary
          class="schedule-day-summary cursor-pointer py-1.5 font-bold capitalize [&_small]:ml-1.5 [&_small]:font-normal [&_small]:opacity-70"
        >
          {{ formatDay(day.date) }} <small>{{ day.games.length }}</small>
        </summary>
        <template v-for="game in day.games" :key="game.id">
          <slot name="game" :game="game" :day="day" />
        </template>
      </details>
    </AppCard>
  </section>
</template>
