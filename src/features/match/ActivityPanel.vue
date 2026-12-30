<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getActionTranslation } from '../../i18n/actionLabel'
import { getIntlLocale, isAppLocale, useLocale } from '../../i18n/useLocale'
import {
  isFoulCoachId,
  isReboundType,
  type GameAction,
  type RecentAction,
  type Team,
  type TeamStats,
} from '../../domain/game'
import type { MatchTimelineEvent } from '../../domain/matchTimeline'
import { useOpponentTeams } from '../../composables/useOpponentTeams'
import { prettyClubName } from '../../services/opponentTeams'

const { t, locale, displayTeamName, displayPlayerName, formatPeriod } = useLocale()
const { teams: opponentTeams } = useOpponentTeams()

const props = defineProps<{
  teams: Team[]
  recentActions: RecentAction[]
  timeline: MatchTimelineEvent[]
  youth: boolean
  teamStats: TeamStats[]
  playerName: (playerId: string) => string
  canUndo: boolean
  playerFouls: Record<string, number>
  readOnly?: boolean
  hideStats?: boolean
  mockupLabels?: boolean
  playerNumber?: (playerId: string) => string
}>()

const emit = defineEmits<{
  'edit-action': [action: GameAction]
  'edit-substitution': [event: MatchTimelineEvent]
  'remove-opponent-score': [action: GameAction]
  undo: []
}>()

const timeFormatter = computed(() => {
  const activeLocale = isAppLocale(locale.value) ? locale.value : 'nl'
  return new Intl.DateTimeFormat(getIntlLocale(activeLocale), { hour: '2-digit', minute: '2-digit' })
})

const activityItems = computed(() =>
  [
    ...props.recentActions.map((item) => ({ kind: 'action' as const, item, createdAt: item.action.createdAt })),
    ...[...props.timeline].reverse().map((item) => ({ kind: 'timeline' as const, item, createdAt: item.createdAt })),
  ].sort((a, b) => b.createdAt - a.createdAt),
)

const activityPanel = ref<HTMLElement | null>(null)
let overflowObserver: ResizeObserver | null = null
let overflowFrame: number | null = null

function updateTimelineOverflow() {
  if (overflowFrame !== null) cancelAnimationFrame(overflowFrame)
  overflowFrame = requestAnimationFrame(() => {
    overflowFrame = null
    activityPanel.value?.querySelectorAll<HTMLElement>('.timeline-flow, .timeline-linked-assist').forEach((row) => {
      row.classList.remove('timeline-condensed')
      const playerOverflow = Array.from(row.querySelectorAll<HTMLElement>('.timeline-player')).some(
        (player) => player.scrollWidth > player.clientWidth,
      )
      row.classList.toggle('timeline-condensed', row.scrollWidth > row.clientWidth || playerOverflow)
    })
    updateTimelineScrollEdges()
  })
}

function updateTimelineScrollEdges(event?: Event) {
  const list =
    event?.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : activityPanel.value?.querySelector<HTMLElement>('.activity-list')
  if (!list) return
  list.classList.toggle('can-scroll-up', list.scrollTop > 1)
  list.classList.toggle('can-scroll-down', list.scrollTop + list.clientHeight < list.scrollHeight - 1)
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && activityPanel.value) {
    overflowObserver = new ResizeObserver(updateTimelineOverflow)
    overflowObserver.observe(activityPanel.value)
  }
  void nextTick(updateTimelineOverflow)
})

watch(activityItems, updateTimelineOverflow, { flush: 'post' })

onBeforeUnmount(() => {
  overflowObserver?.disconnect()
  if (overflowFrame !== null) cancelAnimationFrame(overflowFrame)
})

function actionTime(timestamp: number) {
  return timeFormatter.value.format(timestamp)
}

function actionPlayer(action: GameAction) {
  if (action.playerId !== null) return props.playerName(action.playerId)
  const team = props.teams.find((item) => item.id === action.teamId)
  return team ? displayTeamName(team) : t('teamSetup.away')
}

function isCoachAction(action: GameAction) {
  return isFoulCoachId(action.playerId)
}

function actionLabel(item: RecentAction) {
  const { key, params } = getActionTranslation(
    item.action,
    isAppLocale(locale.value) ? locale.value : 'nl',
    item.personalFoulNumber,
  )
  return t(key, params ?? {})
}

function actionSummaryLabel(item: RecentAction) {
  if (props.mockupLabels) {
    const { action } = item
    if (action.type === 'score') return `+${action.value} ${action.value === 1 ? 'point' : 'points'}`
    if (action.type === 'missed_shot') return `${action.value}PT missed`
    if (action.type === 'foul') return action.foulType ? `Foul (${action.foulType})` : 'Foul'
    if (action.type === 'block') return 'Blocked shot'
    if (action.type === 'steal') return 'Steal'
    if (action.type === 'turnover') return 'Turnover'
    if (action.type === 'rebound') return 'Rebound'
  }
  return actionLabel(item).replace(/\s+\(P\d+\)$/, '')
}

function editableActionEntry(item: RecentAction) {
  if (item.action.playerId !== null) return item
  if (!isReboundType(item.action.type) || !item.action.groupId) return null
  return (
    props.recentActions.find(
      (candidate) => candidate.action.groupId === item.action.groupId && candidate.action.type === 'missed_shot',
    ) ?? null
  )
}

function editTimelineAction(item: RecentAction) {
  const target = editableActionEntry(item)
  if (target) emit('edit-action', target.action)
}

function editTimelineLabel(item: RecentAction) {
  const target = editableActionEntry(item)
  if (!target) return ''
  return t('activity.editAction', {
    player: actionPlayer(target.action),
    action: actionLabel(target),
  })
}

function timelinePlayer(action: GameAction) {
  if (props.mockupLabels && action.playerId === null) {
    const team = props.teams.find((item) => item.id === action.teamId)
    const club = team?.club ?? (team?.zoebas ? 'Zoebas' : '')
    if (club) return prettyClubName(opponentTeams.value, club)
  }
  return actionPlayer(action)
}

function timelinePlayerNumber(action: GameAction) {
  return action.playerId !== null && props.playerNumber ? props.playerNumber(action.playerId) : ''
}

function actionIcon(action: GameAction) {
  if (action.type === 'score') return `+${action.value}`
  if (action.type === 'missed_shot') return action.value === 1 ? 'FT' : String(action.value)
  if (action.type === 'rebound' || action.type === 'offensive_rebound' || action.type === 'defensive_rebound')
    return 'REB'
  if (props.mockupLabels && action.type === 'block') return 'BLK'
  if (props.mockupLabels && action.type === 'steal') return 'STL'
  if (props.mockupLabels && action.type === 'turnover') return 'TO'

  return {
    offensive_rebound: '↗',
    defensive_rebound: '↙',
    rebound: '↕',
    assist: 'A',
    turnover: '↻',
    foul: '!',
    block: '▰',
    steal: '↗',
  }[action.type]
}

function actionIconClass(action: GameAction) {
  if (action.type === 'score') return 'activity-icon-scoring text-[#397f4c] bg-[#e4f3e7]'
  if (action.type === 'missed_shot') return 'activity-icon-missed text-[#c65a51] bg-[#fff8f4]'
  if (action.type === 'assist') return 'activity-icon-assist text-[#80579b] bg-[#eceef2]'
  if (action.type === 'turnover' || action.type === 'foul') {
    return 'activity-icon-incident text-[#77756f] bg-[#f2f1ed]'
  }
  return 'activity-icon-default text-[#77756f] bg-[#f2f1ed]'
}
</script>

<template>
  <section
    ref="activityPanel"
    class="panel activity-panel min-h-112 p-[1.375rem_1.4375rem] max-sm:min-h-0 max-sm:p-[1.1875rem_1.0625rem] [.scoring-live_&]:m-[0_-0.9375rem] [.scoring-live_&]:min-h-0 [.scoring-live_&]:w-[calc(100%+1.875rem)] [.scoring-live_&]:overflow-hidden [.scoring-live_&]:rounded-none [.scoring-live_&]:border-0 [.scoring-live_&]:bg-page [.scoring-live_&]:p-0 max-[43.75rem]:[.scoring-live_&]:mx-[-0.5625rem] max-[43.75rem]:[.scoring-live_&]:w-[calc(100%+1.125rem)] max-[43.75rem]:[.game-live_&]:p-[0.9375rem_0.75rem] [@media_(orientation:landscape)_and_(pointer:coarse)]:[.game-live_&]:min-h-0 [@media_(orientation:landscape)_and_(max-height:37.5rem)]:[.game-live_&]:min-h-0"
  >
    <div
      class="section-title flex items-start justify-between [.scoring-live_&]:relative [.scoring-live_&]:min-h-13 [.scoring-live_&]:items-center [.scoring-live_&]:justify-center [.scoring-live_&]:border-b-0 [.scoring-live_&]:bg-page [.scoring-live_&]:p-[0.75rem_1.25rem]"
    >
      <div class="[.scoring-live_&]:text-center">
        <p class="eyebrow mb-1 [.scoring-live_&]:hidden">{{ t('activity.heading') }}</p>
        <h2
          class="[.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-2xl [.scoring-live_&]:font-semibold [.scoring-live_&]:tracking-normal [.scoring-live_&]:text-white"
        >
          {{ mockupLabels ? 'Game timeline' : t('activity.recent') }}
          <span
            class="count ml-1 inline-grid h-5 min-w-5 place-items-center rounded-full bg-[#f2f1ed] align-[2px] text-2xs text-[#85827b] [.scoring-live_&]:hidden"
            >{{ activityItems.length }}</span
          >
        </h2>
      </div>
      <div
        class="activity-header-actions flex items-center gap-2.5 [.scoring-live_&]:absolute [.scoring-live_&]:right-3.5"
      >
        <button
          v-if="!readOnly"
          class="text-button activity-undo whitespace-nowrap [.scoring-live_&]:opacity-0 [.scoring-live_&]:focus-visible:opacity-100 [.scoring-live_&]:text-ink-soft"
          :disabled="!canUndo"
          @click="emit('undo')"
        >
          <span aria-hidden="true">↶</span
          ><span class="activity-undo-label m-0 align-baseline text-inherit [.scoring-live_&]:hidden">{{
            t('app.undo')
          }}</span>
        </button>
        <span
          class="activity-mark grid size-6 place-items-center rounded-full border border-line text-xs text-muted [.scoring-live_&]:hidden"
          aria-hidden="true"
          >↗</span
        >
      </div>
    </div>

    <TransitionGroup
      v-show="activityItems.length"
      tag="div"
      name="activity"
      class="activity-list mt-3 max-h-100 min-h-44 overflow-y-auto [.scoring-live_&]:m-0 [.scoring-live_&]:min-h-0 [.scoring-live_&]:max-h-none [.scoring-live_&]:overflow-visible"
      @scroll="updateTimelineScrollEdges"
    >
      <template
        v-for="entry in activityItems"
        :key="`${entry.kind}-${entry.kind === 'action' ? entry.item.action.id : entry.item.id}`"
      >
        <div
          v-if="entry.kind === 'action'"
          class="activity-row flex min-h-11 items-center gap-2 border-b border-[#30343c] [.scoring-live_&]:min-h-[4.9375rem] [.scoring-live_&]:gap-3.5 [.scoring-live_&]:border-0 [.scoring-live_&]:p-[0.625rem_1.25rem] [&.activity-linked-score]:[.scoring-live_&]:relative [&.activity-linked-score]:[.scoring-live_&]:min-h-26 [&.activity-linked-score]:[.scoring-live_&]:items-start"
          :class="{
            'activity-away': entry.item.action.teamId === teams[1]?.id,
            'activity-linked-score': !!entry.item.assistName,
          }"
          :style="{
            '--activity-color': teams.find((team) => team.id === entry.item.action.teamId)?.color ?? 'var(--muted)',
          }"
        >
          <template v-for="item in [entry.item]" :key="item.action.id">
            <span
              class="activity-dot size-2 shrink-0 rounded-full bg-[var(--activity-color,var(--muted))] [.scoring-live_&]:hidden"
            ></span>
            <span
              class="activity-action-icon grid size-6 shrink-0 place-items-center rounded-md font-display text-2xs font-bold [.scoring-live_&]:size-12.5 [.scoring-live_&]:rounded-[10px] [.scoring-live_&]:border-0 [.scoring-live_&]:bg-[#f6ae2d] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-2xl [.scoring-live_&]:font-bold [.scoring-live_&]:text-page [&.activity-missed-icon]:[.scoring-live_&]:opacity-50 [.activity-linked-score_&]:[.scoring-live_&]:mt-0.5 [.activity-away_&]:[.scoring-live_&]:bg-blue [.activity-period_&]:[.scoring-live_&]:bg-ink-soft"
              :class="[actionIconClass(item.action), { 'activity-missed-icon': item.action.type === 'missed_shot' }]"
              aria-hidden="true"
              >{{ actionIcon(item.action) }}</span
            >
            <svg
              v-if="item.assistName"
              class="activity-assist-link [.scoring-live_&]:absolute [.scoring-live_&]:top-[61px] [.scoring-live_&]:left-[41px] [.scoring-live_&]:h-8 [.scoring-live_&]:w-7.5 [.scoring-live_&]:fill-none [.scoring-live_&]:stroke-[#84bc9c] [.scoring-live_&]:stroke-2 [.scoring-live_&]:[stroke-linecap:round] [.scoring-live_&]:[stroke-linejoin:round] [.activity-away_&]:[.scoring-live_&]:stroke-blue"
              viewBox="0 0 30 32"
              aria-hidden="true"
            >
              <path d="M4 1v14c0 5 3 8 8 8h13m-6-5 6 5-6 5" />
            </svg>
            <div
              class="activity-description activity-action-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-2xs [&_span]:text-[#97958e] [.scoring-live_&]:flex-row [.scoring-live_&]:items-center [.scoring-live_&]:[&_span]:font-['Barlow',sans-serif] [.scoring-live_&]:[&_span]:text-base [.scoring-live_&]:[&_span]:text-muted [.activity-linked-score_&]:[.scoring-live_&]:flex-col [.activity-linked-score_&]:[.scoring-live_&]:items-stretch [.activity-linked-score_&]:[.scoring-live_&]:gap-2 [.activity-linked-score_&]:[.scoring-live_&]:pt-[0.4375rem]"
            >
              <strong
                class="timeline-flow overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#47453f] [.scoring-live_&]:flex [.scoring-live_&]:min-w-0 [.scoring-live_&]:w-full [.scoring-live_&]:items-center [.scoring-live_&]:gap-3.5 [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-xl [.scoring-live_&]:text-white"
              >
                <span
                  class="timeline-action [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-white"
                  >{{ actionSummaryLabel(item) }}</span
                >
                <span
                  class="timeline-chevron [.scoring-live_&]:flex-none [.scoring-live_&]:!text-[1.625rem] [.scoring-live_&]:!text-white"
                  aria-hidden="true"
                  >›</span
                >
                <span
                  v-if="isCoachAction(item.action)"
                  class="activity-coach-marker mr-1 inline-block min-w-6 rounded bg-[#fff0e8] px-1 py-0.5 text-center font-display text-2xs font-bold text-[#ffad86] [.activity-panel_&]:bg-[#422d28]"
                  :title="t('picker.coach')"
                  >C</span
                >
                <span
                  v-if="timelinePlayerNumber(item.action)"
                  class="timeline-jersey-number -mr-[0.4375rem] [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-[#f6ae2d] [.activity-away_&]:[.scoring-live_&]:!text-blue"
                  >{{ timelinePlayerNumber(item.action) }}</span
                >
                <span
                  class="timeline-player [.scoring-live_&]:min-w-0 [.scoring-live_&]:overflow-hidden [.scoring-live_&]:text-ellipsis [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-normal [.scoring-live_&]:!text-white"
                  >{{ timelinePlayer(item.action) }}</span
                >
                <span
                  v-if="item.personalFoulNumber"
                  class="timeline-chevron [.scoring-live_&]:flex-none [.scoring-live_&]:!text-[1.625rem] [.scoring-live_&]:!text-white"
                  aria-hidden="true"
                  >›</span
                >
                <span
                  v-if="item.personalFoulNumber"
                  class="timeline-foul-number [.scoring-live_&]:flex-none [.scoring-live_&]:rounded [.scoring-live_&]:bg-[#db5461] [.scoring-live_&]:px-[0.3125rem] [.scoring-live_&]:py-[0.1875rem] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:!text-sm [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-page"
                  >P{{ item.personalFoulNumber }}</span
                >
              </strong>
              <div
                v-if="item.assistName"
                class="timeline-linked-assist [.scoring-live_&]:flex [.scoring-live_&]:items-center [.scoring-live_&]:gap-2.5 [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-base [.scoring-live_&]:text-ink-soft"
              >
                <span
                  class="activity-assist-icon [.scoring-live_&]:grid [.scoring-live_&]:h-8.5 [.scoring-live_&]:w-8.5 [.scoring-live_&]:flex-[0_0_34px] [.scoring-live_&]:place-items-center [.scoring-live_&]:rounded-lg [.scoring-live_&]:bg-[#f6ae2d] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:!text-[1.0625rem] [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-page [.activity-away_&]:[.scoring-live_&]:bg-blue"
                  aria-hidden="true"
                  >A</span
                >
                <strong
                  class="[.scoring-live_&]:text-xl [.scoring-live_&]:font-semibold [.scoring-live_&]:text-white"
                  >{{ t('controls.assist') }}</strong
                >
                <span
                  class="timeline-chevron [.scoring-live_&]:flex-none [.scoring-live_&]:!text-[1.625rem] [.scoring-live_&]:!text-white"
                  aria-hidden="true"
                  >›</span
                >
                <span
                  v-if="item.assistPlayerId && playerNumber?.(item.assistPlayerId)"
                  class="timeline-jersey-number -mr-[0.4375rem] [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-[#f6ae2d]"
                  >{{ playerNumber(item.assistPlayerId) }}</span
                >
                <span
                  class="timeline-player assist-attribution text-[#c7a6df] [.scoring-live_&]:min-w-0 [.scoring-live_&]:overflow-hidden [.scoring-live_&]:text-ellipsis [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-normal [.scoring-live_&]:!text-white"
                  >{{ displayPlayerName(item.assistName) }}</span
                >
              </div>
            </div>
            <time
              class="text-2xs text-[#aaa8a1] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-base [.scoring-live_&]:text-muted"
              >{{ actionTime(item.action.createdAt) }}</time
            >
            <button
              v-if="!readOnly && editableActionEntry(item)"
              class="activity-edit size-7.5 shrink-0 rounded-md border border-line bg-control text-[.8125rem] text-[#77756e] hover:border-[#d9d5cd] hover:bg-hover hover:text-orange [.scoring-live_&]:h-12.5 [.scoring-live_&]:w-16 [.scoring-live_&]:rounded-lg [.scoring-live_&]:border-[#f6ca83] [.scoring-live_&]:bg-[#f6ca83] [.scoring-live_&]:text-base [.scoring-live_&]:font-semibold [.scoring-live_&]:text-page"
              :aria-label="editTimelineLabel(item)"
              :title="editTimelineLabel(item)"
              @click="editTimelineAction(item)"
            >
              {{ mockupLabels ? 'edit' : '✎' }}
            </button>
            <button
              v-else-if="!readOnly && item.action.type === 'score'"
              class="activity-edit size-7.5 shrink-0 rounded-md border border-line bg-control text-[.8125rem] text-[#77756e] hover:border-[#d9d5cd] hover:bg-hover hover:text-orange [.scoring-live_&]:h-12.5 [.scoring-live_&]:w-16 [.scoring-live_&]:rounded-lg [.scoring-live_&]:border-[#f6ca83] [.scoring-live_&]:bg-[#f6ca83] [.scoring-live_&]:text-base [.scoring-live_&]:font-semibold [.scoring-live_&]:text-page"
              :aria-label="
                t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', {
                  team: actionPlayer(item.action),
                  count: item.action.value,
                })
              "
              :title="
                t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', {
                  team: actionPlayer(item.action),
                  count: item.action.value,
                })
              "
              @click="emit('remove-opponent-score', item.action)"
            >
              {{ mockupLabels ? 'edit' : '×' }}
            </button>
          </template>
        </div>
        <div
          v-else
          class="activity-row flex min-h-11 items-center gap-2 border-b border-[#30343c] [.scoring-live_&]:min-h-[4.9375rem] [.scoring-live_&]:gap-3.5 [.scoring-live_&]:border-0 [.scoring-live_&]:p-[0.625rem_1.25rem]"
          :class="{ 'activity-period': entry.item.type !== 'substitution' }"
          :style="{ '--activity-color': entry.item.type === 'substitution' ? teams[0]?.color : 'var(--muted)' }"
        >
          <span
            class="activity-dot size-2 shrink-0 rounded-full [.scoring-live_&]:hidden"
            :class="entry.item.type === 'substitution' ? 'bg-[var(--activity-color)]' : 'bg-orange'"
          ></span>
          <span
            class="activity-action-icon grid size-6 shrink-0 place-items-center rounded-md bg-[#f2f1ed] font-display text-2xs font-bold text-[#77756f] [.scoring-live_&]:size-12.5 [.scoring-live_&]:rounded-[10px] [.scoring-live_&]:border-0 [.scoring-live_&]:bg-[#f6ae2d] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-2xl [.scoring-live_&]:font-bold [.scoring-live_&]:text-page [.activity-period_&]:[.scoring-live_&]:bg-ink-soft"
            aria-hidden="true"
            >{{ entry.item.type === 'substitution' ? 'SUB' : '◷' }}</span
          >
          <div
            class="activity-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-2xs [&_span]:text-[#97958e] [.scoring-live_&]:flex-row [.scoring-live_&]:items-center [.scoring-live_&]:[&_span]:font-['Barlow',sans-serif] [.scoring-live_&]:[&_span]:text-base [.scoring-live_&]:[&_span]:text-muted"
          >
            <strong
              v-if="entry.item.type !== 'substitution'"
              class="overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#47453f] [.scoring-live_&]:text-xl [.scoring-live_&]:font-semibold [.scoring-live_&]:text-white"
              >{{
                t(entry.item.type === 'period_start' ? 'activity.periodStart' : 'activity.periodEnd', {
                  period: formatPeriod(entry.item.period, youth),
                })
              }}</strong
            >
            <div
              v-else
              class="timeline-substitution [.scoring-live_&]:grid [.scoring-live_&]:min-w-0 [.scoring-live_&]:w-full [.scoring-live_&]:grid-cols-[max-content_auto_minmax(0,1fr)] [.scoring-live_&]:items-center [.scoring-live_&]:gap-x-3.5 [.scoring-live_&]:gap-y-2"
            >
              <span
                v-if="entry.item.out.length"
                class="timeline-substitution-out timeline-substitution-column [.scoring-live_&]:flex [.scoring-live_&]:min-w-0 [.scoring-live_&]:flex-col [.scoring-live_&]:items-stretch [.scoring-live_&]:gap-2 [.scoring-live_&]:opacity-50"
              >
                <span
                  v-for="player in entry.item.out"
                  :key="`out-${player.id}`"
                  class="timeline-substitution-player inline-flex min-w-0 items-center [.scoring-live_&]:gap-3.5"
                >
                  <span
                    v-if="player.jerseyNumber"
                    class="timeline-jersey-number -mr-[0.4375rem] [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-[#f6ae2d]"
                    >{{ player.jerseyNumber }}</span
                  >
                  <span
                    class="timeline-player [.scoring-live_&]:min-w-0 [.scoring-live_&]:overflow-hidden [.scoring-live_&]:text-ellipsis [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-normal [.scoring-live_&]:!text-white"
                    >{{ displayPlayerName(player.name) }}</span
                  >
                </span>
              </span>
              <span
                v-if="entry.item.out.length && entry.item.in.length"
                class="timeline-chevron [.scoring-live_&]:self-center [.scoring-live_&]:!text-[1.625rem] [.scoring-live_&]:!text-white"
                aria-hidden="true"
                >›</span
              >
              <span
                v-if="entry.item.in.length"
                class="timeline-substitution-in timeline-substitution-column [.scoring-live_&]:flex [.scoring-live_&]:min-w-0 [.scoring-live_&]:flex-col [.scoring-live_&]:items-stretch [.scoring-live_&]:gap-2 [&_.timeline-player]:[.scoring-live_&]:!text-white"
              >
                <span
                  v-for="player in entry.item.in"
                  :key="`in-${player.id}`"
                  class="timeline-substitution-player inline-flex min-w-0 items-center [.scoring-live_&]:gap-3.5"
                >
                  <span
                    v-if="player.jerseyNumber"
                    class="timeline-jersey-number -mr-[0.4375rem] [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-bold [.scoring-live_&]:!text-[#f6ae2d]"
                    >{{ player.jerseyNumber }}</span
                  >
                  <span
                    class="timeline-player [.scoring-live_&]:min-w-0 [.scoring-live_&]:overflow-hidden [.scoring-live_&]:text-ellipsis [.scoring-live_&]:!text-xl [.scoring-live_&]:!font-normal [.scoring-live_&]:!text-white"
                    >{{ displayPlayerName(player.name) }}</span
                  >
                </span>
              </span>
            </div>
          </div>
          <time
            class="text-2xs text-[#aaa8a1] [.scoring-live_&]:font-['Barlow',sans-serif] [.scoring-live_&]:text-base [.scoring-live_&]:text-muted"
            >{{ actionTime(entry.item.createdAt) }}</time
          >
          <button
            v-if="!readOnly && entry.item.type === 'substitution'"
            class="activity-edit size-7.5 shrink-0 rounded-md border border-line bg-control text-[.8125rem] text-[#77756e] hover:border-[#d9d5cd] hover:bg-hover hover:text-orange [.scoring-live_&]:h-12.5 [.scoring-live_&]:w-16 [.scoring-live_&]:rounded-lg [.scoring-live_&]:border-[#f6ca83] [.scoring-live_&]:bg-[#f6ca83] [.scoring-live_&]:text-base [.scoring-live_&]:font-semibold [.scoring-live_&]:text-page"
            :aria-label="t('activity.editSubstitution')"
            :title="t('activity.editSubstitution')"
            @click="emit('edit-substitution', entry.item)"
          >
            {{ mockupLabels ? 'edit' : '✎' }}
          </button>
        </div>
      </template>
    </TransitionGroup>
    <div
      v-if="!activityItems.length"
      class="empty-state flex min-h-44 flex-col items-center justify-center gap-1.5 text-muted [.scoring-live_&]:min-h-27.5 [.scoring-live_&]:bg-page"
    >
      <div class="empty-icon mb-1 grid size-8 place-items-center rounded-full bg-[#f7f6f3] text-xl text-[#aaa79f]">
        ◎
      </div>
      <strong class="text-2xs font-semibold text-muted [.scoring-live_&]:text-ink-soft">{{
        t('activity.emptyTitle')
      }}</strong>
      <span class="text-2xs">{{ t('activity.emptyDescription') }}</span>
    </div>

    <div v-if="!hideStats" class="divider my-4 h-px bg-line [.scoring-live_&]:hidden"></div>
    <div v-if="!hideStats" class="stats-heading flex items-center justify-between [.scoring-live_&]:hidden">
      <p class="eyebrow m-0">{{ t('activity.stats') }}</p>
      <span class="text-3xs font-bold tracking-[0.8px] text-[#78bb8b]">{{ t('activity.live') }}</span>
    </div>
    <div v-if="!hideStats" class="team-stats mt-2.5 [.scoring-live_&]:hidden">
      <div
        v-for="team in teams"
        :key="team.id"
        class="team-stat-row flex min-h-8 items-center justify-between gap-2.5 border-b border-[#30343c]"
      >
        <div class="team-stat-name flex min-w-0 items-center gap-2">
          <span
            class="team-dot size-2 shrink-0 rounded-full bg-[var(--team-color)]"
            :style="{ '--team-color': team.color }"
          ></span>
          <strong class="overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#5c5a54]">{{
            displayTeamName(team)
          }}</strong>
        </div>
        <div
          class="stat-values flex flex-wrap justify-end gap-x-2.5 gap-y-[5px] text-3xs tracking-[0.3px] whitespace-nowrap text-[#a09e97]"
        >
          <template v-for="stats in teamStats.filter((item) => item.teamId === team.id)" :key="stats.teamId">
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.offensiveRebounds }}</b>
              {{ t('activity.oreb') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.defensiveRebounds }}</b>
              {{ t('activity.dreb') }}</span
            >
            <span v-if="stats.legacyRebounds"
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.legacyRebounds }}</b> {{ t('activity.reb') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.assists }}</b> {{ t('activity.ast') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.turnovers }}</b> {{ t('activity.to') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.fouls }}</b> {{ t('activity.fouls') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.blocks }}</b> {{ t('activity.blk') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.steals }}</b> {{ t('activity.stl') }}</span
            >
            <span
              ><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.missedShots }}</b> {{ t('activity.missed') }}</span
            >
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
