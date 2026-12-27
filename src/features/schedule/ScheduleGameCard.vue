<script setup lang="ts">
import { computed } from 'vue'
import ScheduleSide from './ScheduleSide.vue'
import { winnerSide, type ScheduleGame } from '../../domain/schedule'

const props = withDefaults(
  defineProps<{
    game: ScheduleGame
    mode?: 'open' | 'upcoming' | 'history'
    live?: boolean
    liveLabel?: string
    clickable?: boolean
    disabled?: boolean
    timeTitle?: string
  }>(),
  {
    mode: 'open',
    live: false,
    liveLabel: 'Live',
    clickable: false,
    disabled: false,
    timeTitle: undefined,
  },
)

const emit = defineEmits<{ select: [] }>()
const homeWinner = computed(() => winnerSide(props.game) === 'home')
const awayWinner = computed(() => winnerSide(props.game) === 'away')
</script>

<template>
  <article
    class="session-row schedule-game relative grid gap-1.5 border-t border-line py-3.5"
    :class="{ 'is-live': live }"
  >
    <component
      :is="clickable ? 'button' : 'div'"
      :type="clickable ? 'button' : undefined"
      :disabled="clickable ? disabled : undefined"
      class="schedule-match grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,1fr)] items-center gap-3"
      :class="{
        'schedule-open-trigger w-full cursor-pointer border-0 bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:content-[attr(data-overlay)]':
          clickable,
      }"
      data-overlay=""
      @click="clickable && emit('select')"
    >
      <ScheduleSide
        :team="game.homeTeam"
        :club="game.homeClub"
        :logo-url="game.homeLogoUrl"
        :position="mode === 'upcoming' ? game.homePosition : undefined"
      />
      <span
        class="schedule-center grid min-w-0 items-center justify-items-center gap-1 self-center text-center break-anywhere"
      >
        <span v-if="game.venue || mode === 'history'" class="schedule-venue text-[0.9em] opacity-75">{{
          game.venue
        }}</span>
        <span
          v-if="live"
          class="schedule-score is-live inline-flex animate-[live-score-pulse_1.6s_ease-in-out_infinite] flex-col items-center rounded-xl bg-[#e5484d] px-3.5 py-1 text-[2em] leading-[1.2] text-white motion-reduce:animate-none"
        >
          <span>{{ game.homeScore ?? 0 }} – {{ game.awayScore ?? 0 }}</span>
          <span class="live-score-label text-[0.4em] font-bold tracking-[0.08em] uppercase">{{ liveLabel }}</span>
        </span>
        <span
          v-else-if="mode === 'history'"
          class="schedule-score inline-flex items-center gap-2 rounded-xl bg-line px-3.5 py-1 text-[2em] leading-[1.2]"
        >
          <span :class="{ 'is-winner font-extrabold': homeWinner }">{{ game.homeScore ?? '–' }}</span>
          –
          <span :class="{ 'is-winner font-extrabold': awayWinner }">{{ game.awayScore ?? '–' }}</span>
        </span>
        <time
          class="schedule-time"
          :title="timeTitle"
          :class="live || mode === 'history' ? 'is-small text-[0.9em] leading-normal' : 'text-[2em] leading-[1.2]'"
          >{{ game.startTime }}</time
        >
      </span>
      <ScheduleSide
        :team="game.awayTeam"
        :club="game.awayClub"
        :logo-url="game.awayLogoUrl"
        :position="mode === 'upcoming' ? game.awayPosition : undefined"
      />
    </component>
    <slot />
  </article>
</template>
