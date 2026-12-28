<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../../i18n/useLocale'
import type { Team } from '../../domain/game'
import { regulationPeriods } from '../../domain/gameClock'
import AppIconButton from '../../ui/AppIconButton.vue'
import TeamScore from './TeamScore.vue'

const { t, formatPeriod } = useLocale()

type ScoreNotification = { id: number; teamId: string; value: 1 | 2 | 3 }
type PeriodScore = { period: number; scores: { id: string; points: number }[] }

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
  mockupLabels?: boolean
  periodScores?: PeriodScore[]
  backLabel?: string
}>()

const periodText = computed(() => {
  const period = props.period ?? 0
  if (period <= 0) return ''
  if (props.mockupLabels) return periodLabel(period)
  return !props.youth || period > regulationPeriods(props.youth)
    ? formatPeriod(period, props.youth, true)
    : String(period)
})

const startLabelLines = computed(() => {
  const words = t('scoreboard.start').split(/\s+/)
  if (words.length < 2) return words
  const splitAt = Math.ceil(words.length / 2)
  return [words.slice(0, splitAt).join(' '), words.slice(splitAt).join(' ')]
})

const scoreNotifications = ref<ScoreNotification[]>([])
const periodPopoverOpen = ref(false)
const periodControl = ref<HTMLElement | null>(null)
const periodToggle = ref<HTMLButtonElement | null>(null)
watch(
  () => props.scoreNotification,
  (notification) => {
    if (notification) scoreNotifications.value.push(notification)
  },
  { flush: 'sync' },
)

function removeNotification(id: number) {
  scoreNotifications.value = scoreNotifications.value.filter((notification) => notification.id !== id)
}

function periodLabel(period: number) {
  if (!props.mockupLabels) return formatPeriod(period, props.youth, true)
  const regulation = regulationPeriods(props.youth)
  if (period > regulation) return `OT${period - regulation}`
  return `${props.youth ? 'P' : 'Q'}${period}`
}

function closePeriodPopover(restoreFocus = false) {
  periodPopoverOpen.value = false
  if (restoreFocus) void nextTick(() => periodToggle.value?.focus())
}

function handleDocumentPointer(event: PointerEvent) {
  if (periodPopoverOpen.value && !periodControl.value?.contains(event.target as Node)) closePeriodPopover()
}

function handleDocumentKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && periodPopoverOpen.value) {
    event.preventDefault()
    closePeriodPopover(true)
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointer)
  document.addEventListener('keydown', handleDocumentKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointer)
  document.removeEventListener('keydown', handleDocumentKey)
})

const emit = defineEmits<{
  'team-color-change': [teamId: string, color: string]
  'toggle-game': []
  'new-match': []
  'next-period': []
  'finish-match': []
  back: []
}>()

function startNextPeriod() {
  closePeriodPopover()
  emit('next-period')
}

function finishMatch() {
  closePeriodPopover()
  emit('finish-match')
}
</script>

<template>
  <section
    class="scoreboard panel grid min-h-0 grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)] items-center px-6 py-2.5 max-sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] max-sm:px-2.5 max-sm:py-2"
    :class="{ 'scoreboard-pregame': !gameStarted && !matchFinished && !readOnly }"
    :aria-label="t('scoreboard.label')"
  >
    <AppIconButton
      v-if="backLabel"
      class="scoreboard-back-button"
      :variant="mockupLabels ? 'scoring' : 'secondary'"
      :aria-label="backLabel"
      :title="backLabel"
      @click="emit('back')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7M7 12h11" /></svg>
    </AppIconButton>
    <TeamScore
      :team="teams[0]"
      side="home"
      :points="scores[0]?.points ?? 0"
      :fouls="teamFouls[teams[0].id] ?? 0"
      :notifications="scoreNotifications.filter((item) => item.teamId === teams[0].id)"
      :read-only="readOnly"
      @color-change="(id, color) => emit('team-color-change', id, color)"
      @notification-end="removeNotification"
    />
    <div class="score-middle flex min-w-0 flex-col items-center gap-0.5">
      <div class="score-status flex flex-wrap items-center justify-center gap-1">
        <span
          class="live-pill inline-flex items-center gap-1.5 rounded-3xl border border-line px-2 py-1 text-3xs font-bold tracking-[0.8px] text-muted [&.active]:border-[#9f6048] [&.active]:bg-[#422d28] [&.active]:text-[#ffe3d7]"
          :class="{ active: gameStarted }"
        >
          <span
            class="size-1.5 rounded-full bg-[#c6c4bd] [.active_&]:bg-orange [.active_&]:shadow-[0_0_0_3px_#f26a3620]"
          ></span
          >{{ t(matchFinished ? 'statistics.finished' : gameStarted ? 'scoreboard.live' : 'scoreboard.ready') }}
        </span>
      </div>
      <div v-if="periodText" ref="periodControl" class="period-control">
        <button
          v-if="!readOnly"
          ref="periodToggle"
          class="score-period font-display text-3xl leading-none font-bold text-ink"
          type="button"
          :aria-expanded="periodPopoverOpen ? 'true' : 'false'"
          aria-controls="period-score-popover"
          @click="periodPopoverOpen = !periodPopoverOpen"
        >
          {{ periodText }}
        </button>
        <span v-else class="score-period font-display text-3xl leading-none font-bold text-ink">{{ periodText }}</span>

        <div
          v-if="periodPopoverOpen"
          id="period-score-popover"
          class="period-popover"
          role="dialog"
          :aria-label="mockupLabels ? 'Period scores' : t('scoreboard.label')"
        >
          <div class="period-popover-heading">
            <strong>{{ mockupLabels ? 'Period scores' : t('scoreboard.label') }}</strong>
            <button
              class="period-popover-close"
              type="button"
              :aria-label="mockupLabels ? 'Close' : t('teamSetup.cancel')"
              @click="closePeriodPopover(true)"
            >
              ×
            </button>
          </div>
          <div class="period-score-list">
            <div
              v-for="entry in periodScores ?? []"
              :key="entry.period"
              class="period-score-row"
              :class="{ 'is-current': entry.period === period }"
            >
              <span>{{ periodLabel(entry.period) }}</span>
              <strong>{{ entry.scores[0]?.points ?? 0 }}</strong>
              <i aria-hidden="true">–</i>
              <strong>{{ entry.scores[1]?.points ?? 0 }}</strong>
            </div>
          </div>
          <div class="period-popover-actions">
            <button
              v-if="period !== 0 && !matchFinished"
              class="period-popover-primary"
              type="button"
              @click="startNextPeriod"
            >
              {{
                mockupLabels
                  ? 'Start next period'
                  : t(
                      period !== undefined && period >= regulationPeriods(youth)
                        ? 'scoreboard.nextOvertime'
                        : 'scoreboard.nextPeriod',
                    )
              }}
            </button>
            <button
              v-if="canFinishMatch && !matchFinished"
              class="period-popover-finish"
              type="button"
              @click="finishMatch"
            >
              {{ mockupLabels ? 'Close match' : t('statistics.finishMatch') }}
            </button>
          </div>
        </div>
      </div>
      <template v-if="!readOnly">
        <button
          v-if="!gameStarted && !matchFinished"
          class="start-button"
          :disabled="!canStart"
          @click="emit('toggle-game')"
        >
          <span class="start-button-label">
            <span v-for="line in startLabelLines" :key="line">{{ line }}</span>
          </span>
        </button>
        <button
          v-if="!mockupLabels && period !== 0 && !matchFinished"
          class="new-match-button border-0 bg-transparent p-0 text-2xs whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2"
          type="button"
          @click="emit('next-period')"
        >
          {{
            t(
              period !== undefined && period >= regulationPeriods(youth)
                ? 'scoreboard.nextOvertime'
                : 'scoreboard.nextPeriod',
            )
          }}
        </button>
        <button
          v-if="!mockupLabels && canFinishMatch && !matchFinished"
          class="new-match-button border-0 bg-transparent p-0 text-2xs whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2"
          type="button"
          @click="emit('finish-match')"
        >
          {{ t('statistics.finishMatch') }}
        </button>
        <button
          v-if="canStartNewMatch"
          class="new-match-button border-0 bg-transparent p-0 text-2xs whitespace-nowrap text-[#77756e] underline decoration-auto underline-offset-2"
          type="button"
          @click="emit('new-match')"
        >
          {{ t('teamSetup.newGame') }}
        </button>
      </template>
    </div>
    <TeamScore
      :team="teams[1]"
      side="away"
      :points="scores[1]?.points ?? 0"
      :fouls="teamFouls[teams[1].id] ?? 0"
      :notifications="scoreNotifications.filter((item) => item.teamId === teams[1].id)"
      :read-only="readOnly"
      @color-change="(id, color) => emit('team-color-change', id, color)"
      @notification-end="removeNotification"
    />
  </section>
</template>
