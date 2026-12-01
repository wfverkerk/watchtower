<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocale } from '../i18n/useLocale'
import type { Team } from '../domain/game'
import { regulationPeriods } from '../domain/gameClock'
import TeamScore from './TeamScore.vue'

const { t, formatPeriod } = useLocale()

type ScoreNotification = { id: number; teamId: string; value: 1 | 2 | 3 }

const props = defineProps<{
  teams: Team[]
  scores: { id: string; points: number }[]
  scoreNotification: ScoreNotification | null
  gameStarted: boolean
  matchFinished?: boolean
  canFinishMatch?: boolean
  canStart: boolean
  canStartNewMatch: boolean
  period?: number
  youth: boolean
  teamFouls: Record<string, number>
  readOnly?: boolean
}>()

const periodText = computed(() => {
  const period = props.period ?? 0
  if (period <= 0) return ''
  return !props.youth || period > regulationPeriods(props.youth) ? formatPeriod(period, props.youth, true) : String(period)
})

const scoreNotifications = ref<ScoreNotification[]>([])
watch(() => props.scoreNotification, (notification) => {
  if (notification) scoreNotifications.value.push(notification)
}, { flush: 'sync' })

function removeNotification(id: number) {
  scoreNotifications.value = scoreNotifications.value.filter((notification) => notification.id !== id)
}

const emit = defineEmits<{
  'team-name-change': [teamId: string, name: string]
  'team-color-change': [teamId: string, color: string]
  'toggle-game': []
  'new-match': []
  'next-period': []
  'finish-match': []
}>()
</script>

<template>
  <section class="scoreboard panel grid min-h-0 grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)] items-center px-6 py-2.5 max-sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] max-sm:px-2.5 max-sm:py-2" :aria-label="t('scoreboard.label')">
    <TeamScore :team="teams[0]" side="home" :points="scores[0]?.points ?? 0" :fouls="teamFouls[teams[0].id] ?? 0" :notifications="scoreNotifications.filter((item) => item.teamId === teams[0].id)" :read-only="readOnly" @name-change="(id, name) => emit('team-name-change', id, name)" @color-change="(id, color) => emit('team-color-change', id, color)" @notification-end="removeNotification" />
    <div class="score-middle flex min-w-0 flex-col items-center gap-[3px]">
      <div class="score-status flex flex-wrap items-center justify-center gap-1">
        <span class="live-pill inline-flex items-center gap-1.5 rounded-[20px] border border-[#edebe6] px-2 py-[5px] text-[8px] font-bold tracking-[0.8px] text-[#98968f] [&.active]:border-[#f8d7c7] [&.active]:bg-[#fff8f4] [&.active]:text-[#d65b2b] dark:border-line" :class="{ active: gameStarted }">
          <span class="size-[5px] rounded-full bg-[#c6c4bd] [.active_&]:bg-orange [.active_&]:shadow-[0_0_0_3px_#f26a3620]"></span>{{ t(matchFinished ? 'statistics.finished' : gameStarted ? 'scoreboard.live' : 'scoreboard.ready') }}
        </span>
      </div>
      <span v-if="periodText" class="score-period font-display text-[34px] leading-none font-bold text-ink">{{ periodText }}</span>
      <template v-if="!readOnly">
        <button
          v-if="!gameStarted && !matchFinished"
          class="start-button flex w-[138px] items-center justify-between rounded-md border-0 bg-orange px-[11px] py-[9px] text-[10px] font-bold text-white transition-colors hover:bg-[#df5b2b] disabled:cursor-not-allowed disabled:bg-[#e8e6e1] disabled:text-[#aaa79f] max-sm:w-28 max-sm:p-2 max-sm:text-[9px] max-xs:w-[104px]"
          :disabled="!canStart"
          @click="emit('toggle-game')"
        >
          {{ t('scoreboard.start') }}
          <span class="text-[9px]" aria-hidden="true">▶</span>
        </button>
        <button v-if="period !== 0 && !matchFinished" class="new-match-button border-0 bg-transparent p-0 text-[10px] whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2" type="button" @click="emit('next-period')">
          {{ t(period !== undefined && period >= regulationPeriods(youth) ? 'scoreboard.nextOvertime' : 'scoreboard.nextPeriod') }}
        </button>
        <button v-if="canFinishMatch && !matchFinished" class="new-match-button border-0 bg-transparent p-0 text-[10px] whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2" type="button" @click="emit('finish-match')">
          {{ t('statistics.finishMatch') }}
        </button>
        <button v-if="canStartNewMatch" class="new-match-button border-0 bg-transparent p-0 text-[10px] whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2" type="button" @click="emit('new-match')">
          {{ t('teamSetup.newGame') }}
        </button>
      </template>
    </div>
    <TeamScore :team="teams[1]" side="away" :points="scores[1]?.points ?? 0" :fouls="teamFouls[teams[1].id] ?? 0" :notifications="scoreNotifications.filter((item) => item.teamId === teams[1].id)" :read-only="readOnly" @name-change="(id, name) => emit('team-name-change', id, name)" @color-change="(id, color) => emit('team-color-change', id, color)" @notification-end="removeNotification" />
  </section>
</template>
