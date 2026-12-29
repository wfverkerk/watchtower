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
    collapsible?: boolean
  }>(),
  {
    expanded: () => false,
    collapsible: true,
  },
)
</script>

<template>
  <section class="schedule-list-section grid gap-2">
    <header class="schedule-list-heading">
      <h2 class="text-xl">{{ title }}</h2>
      <slot name="header" />
    </header>
    <AppCard class="schedule-list-card">
      <p v-if="!days.length" class="statistics-hint">{{ empty }}</p>
      <component
        :is="collapsible ? 'details' : 'div'"
        v-for="(day, index) in days"
        :key="day.date"
        class="history-day border-t border-line py-2"
        :open="collapsible ? expanded(day.date, index) : undefined"
      >
        <component
          :is="collapsible ? 'summary' : 'div'"
          class="schedule-day-summary py-1.5 font-bold capitalize [&_small]:ml-1.5 [&_small]:font-normal [&_small]:opacity-70"
          :class="{ 'cursor-pointer': collapsible }"
        >
          {{ formatDay(day.date) }} <small>{{ day.games.length }}</small>
        </component>
        <template v-for="game in day.games" :key="game.id">
          <slot name="game" :game="game" :day="day" />
        </template>
      </component>
    </AppCard>
  </section>
</template>
