<script setup lang="ts">
import { computed } from 'vue'
import { getActionTranslation } from '../../i18n/actionLabel'
import { getIntlLocale, isAppLocale, useLocale } from '../../i18n/useLocale'
import { isFoulCoachId, type GameAction, type RecentAction, type Team, type TeamStats } from '../../domain/game'
import type { MatchTimelineEvent, TimelinePlayer } from '../../domain/matchTimeline'

const { t, locale, displayTeamName, displayPlayerName, formatPeriod } = useLocale()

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
  'remove-opponent-score': [action: GameAction]
  undo: []
}>()

const timeFormatter = computed(() => {
  const activeLocale = isAppLocale(locale.value) ? locale.value : 'nl'
  return new Intl.DateTimeFormat(getIntlLocale(activeLocale), { hour: '2-digit', minute: '2-digit' })
})

const activityItems = computed(() => [
  ...props.recentActions.map((item) => ({ kind: 'action' as const, item, createdAt: item.action.createdAt })),
  ...[...props.timeline].reverse().map((item) => ({ kind: 'timeline' as const, item, createdAt: item.createdAt })),
].sort((a, b) => b.createdAt - a.createdAt))

function timelinePlayers(players: TimelinePlayer[]) {
  return players.map((player) => `${player.jerseyNumber ? `#${player.jerseyNumber} ` : ''}${displayPlayerName(player.name)}`).join(', ')
}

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
  const { key, params } = getActionTranslation(item.action, isAppLocale(locale.value) ? locale.value : 'nl', item.personalFoulNumber)
  return t(key, params ?? {})
}

function actionSummaryLabel(item: RecentAction) {
  if (props.mockupLabels) {
    const { action } = item
    if (action.type === 'score') return `+${action.value} ${action.value === 1 ? 'point' : 'points'}`
    if (action.type === 'missed_shot') return `${action.value}PT missed`
    if (action.type === 'foul') return action.foulType === 'P' ? 'Personal foul' : 'Foul'
    if (action.type === 'block') return 'Blocked shot'
    if (action.type === 'steal') return 'Steal'
    if (action.type === 'turnover') return 'Turnover'
    if (action.type === 'rebound') return 'Rebound'
  }
  return actionLabel(item).replace(/\s+\(P\d+\)$/, '')
}

function timelinePlayer(action: GameAction) {
  if (props.mockupLabels && action.playerId === null) return 'Opponent'
  return actionPlayer(action)
}

function timelinePlayerNumber(action: GameAction) {
  return action.playerId !== null && props.playerNumber ? props.playerNumber(action.playerId) : ''
}

function actionIcon(action: GameAction) {
  if (action.type === 'score') return `+${action.value}`
  if (action.type === 'missed_shot') return action.value === 1 ? 'FT' : String(action.value)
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
  if (action.type === 'score') return 'text-[#347f4c] bg-[#e8f3eb]'
  if (action.type === 'missed_shot') return 'text-[#b85b55] bg-[#f8e9e7]'
  if (action.type === 'assist') return 'text-[#80579b] bg-[#f0e9f5]'
  return 'text-[#77756f] bg-[#f2f1ed]'
}
</script>

<template>
  <section class="panel activity-panel min-h-[450px] p-[22px_23px] max-sm:min-h-0 max-sm:p-[19px_17px]">
    <div class="section-title flex items-start justify-between">
      <div>
        <p class="eyebrow mb-[5px]">{{ t('activity.heading') }}</p>
        <h2>{{ mockupLabels ? 'Game timeline' : t('activity.recent') }} <span class="count ml-1 inline-grid h-[19px] min-w-[19px] place-items-center rounded-full bg-[#f2f1ed] align-[2px] text-[9px] text-[#85827b]">{{ activityItems.length }}</span></h2>
      </div>
      <div class="activity-header-actions flex items-center gap-2.5">
        <button v-if="!readOnly" class="text-button activity-undo whitespace-nowrap" :disabled="!canUndo" @click="emit('undo')">
          <span aria-hidden="true">↶</span><span class="activity-undo-label m-0 text-inherit align-baseline">{{ t('app.undo') }}</span>
        </button>
        <span class="activity-mark grid size-6 place-items-center rounded-full border border-[#eeece7] text-xs text-[#a4a199] dark:border-line" aria-hidden="true">↗</span>
      </div>
    </div>

    <TransitionGroup v-show="activityItems.length" tag="div" name="activity" class="activity-list mt-[13px] max-h-[400px] min-h-[176px] overflow-y-auto">
      <template v-for="entry in activityItems" :key="`${entry.kind}-${entry.kind === 'action' ? entry.item.action.id : entry.item.id}`">
      <div v-if="entry.kind === 'action'" class="activity-row flex min-h-11 items-center gap-2 border-b border-[#f1efeb] dark:border-[#30343c]" :class="{ 'activity-away': entry.item.action.teamId === teams[1]?.id }" :style="{ '--activity-color': teams.find((team) => team.id === entry.item.action.teamId)?.color ?? 'var(--muted)' }">
        <template v-for="item in [entry.item]" :key="item.action.id">
        <span class="activity-dot size-[7px] shrink-0 rounded-full bg-[var(--activity-color,var(--muted))]"></span>
        <span class="activity-action-icon grid size-[22px] shrink-0 place-items-center rounded-md font-display text-[10px] font-bold" :class="actionIconClass(item.action)" aria-hidden="true">{{ actionIcon(item.action) }}</span>
        <div class="activity-description activity-action-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-[9px] [&_span]:text-[#97958e]">
          <strong class="timeline-flow overflow-hidden text-ellipsis whitespace-nowrap text-[10px] font-semibold text-[#47453f]">
            <span class="timeline-action">{{ actionSummaryLabel(item) }}</span>
            <span class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="isCoachAction(item.action)" class="activity-coach-marker mr-1 inline-block min-w-[22px] rounded-[5px] bg-[#fff0e8] px-1 py-[3px] text-center font-display text-[10px] font-bold text-[#c65a31]" :title="t('picker.coach')">C</span>
            <span v-if="timelinePlayerNumber(item.action)" class="timeline-jersey-number">{{ timelinePlayerNumber(item.action) }}</span>
            <span class="timeline-player">{{ timelinePlayer(item.action) }}</span>
            <span v-if="item.personalFoulNumber" class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="item.personalFoulNumber" class="timeline-foul-number">P{{ item.personalFoulNumber }}</span>
            <template v-if="item.assistName"><span class="timeline-chevron" aria-hidden="true">›</span><span class="assist-attribution">{{ displayPlayerName(item.assistName) }}</span></template>
          </strong>
        </div>
        <time class="text-[9px] text-[#aaa8a1]">{{ actionTime(item.action.createdAt) }}</time>
        <button
          class="activity-edit ui-activity-edit"
          v-if="!readOnly && item.action.playerId !== null"
          :aria-label="t('activity.editAction', { player: actionPlayer(item.action), action: actionLabel(item) })"
          :title="t('activity.editAction', { player: actionPlayer(item.action), action: actionLabel(item) })"
          @click="emit('edit-action', item.action)"
        >{{ mockupLabels ? 'edit' : '✎' }}</button>
        <button
          v-else-if="!readOnly && item.action.type === 'score'"
          class="activity-edit ui-activity-edit"
          :aria-label="t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', { team: actionPlayer(item.action), count: item.action.value })"
          :title="t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', { team: actionPlayer(item.action), count: item.action.value })"
          @click="emit('remove-opponent-score', item.action)"
        >{{ mockupLabels ? 'edit' : '×' }}</button>
        </template>
      </div>
      <div v-else class="activity-row flex min-h-11 items-center gap-2 border-b border-[#f1efeb] dark:border-[#30343c]" :style="{ '--activity-color': entry.item.type === 'substitution' ? teams[0]?.color : 'var(--muted)' }">
        <span class="activity-dot size-[7px] shrink-0 rounded-full" :class="entry.item.type === 'substitution' ? 'bg-[var(--activity-color)]' : 'bg-orange'"></span>
        <span class="activity-action-icon grid size-[22px] shrink-0 place-items-center rounded-md bg-[#f2f1ed] font-display text-[10px] font-bold text-[#77756f]" aria-hidden="true">{{ entry.item.type === 'substitution' ? '⇄' : '◷' }}</span>
        <div class="activity-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-[9px] [&_span]:text-[#97958e]">
          <strong class="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] font-semibold text-[#47453f]">{{ entry.item.type === 'substitution' ? t('activity.substitution') : t(entry.item.type === 'period_start' ? 'activity.periodStart' : 'activity.periodEnd', { period: formatPeriod(entry.item.period, youth) }) }}</strong>
          <template v-if="entry.item.type === 'substitution'">
            <span v-if="entry.item.out.length">{{ t('activity.playersOut', { players: timelinePlayers(entry.item.out) }) }}</span>
            <span v-if="entry.item.in.length">{{ t('activity.playersIn', { players: timelinePlayers(entry.item.in) }) }}</span>
          </template>
        </div>
        <time class="text-[9px] text-[#aaa8a1]">{{ actionTime(entry.item.createdAt) }}</time>
      </div>
      </template>
    </TransitionGroup>
    <div v-if="!activityItems.length" class="empty-state flex min-h-[176px] flex-col items-center justify-center gap-1.5 text-[#a3a198]">
      <div class="empty-icon mb-[3px] grid size-[33px] place-items-center rounded-full bg-[#f6f5f2] text-xl text-[#aaa79e]">◎</div>
      <strong class="text-[10px] font-semibold text-[#77756e]">{{ t('activity.emptyTitle') }}</strong>
      <span class="text-[9px]">{{ t('activity.emptyDescription') }}</span>
    </div>

    <div v-if="!hideStats" class="divider my-[17px] h-px bg-line"></div>
    <div v-if="!hideStats" class="stats-heading flex items-center justify-between">
      <p class="eyebrow m-0">{{ t('activity.stats') }}</p>
      <span class="text-[8px] font-bold tracking-[0.8px] text-[#78a582]">{{ t('activity.live') }}</span>
    </div>
    <div v-if="!hideStats" class="team-stats mt-2.5">
      <div v-for="team in teams" :key="team.id" class="team-stat-row flex min-h-[34px] items-center justify-between gap-2.5 border-b border-[#f5f3ef] dark:border-[#30343c]">
        <div class="team-stat-name flex min-w-0 items-center gap-[7px]">
          <span class="team-dot size-[7px] shrink-0 rounded-full bg-[var(--team-color)]" :style="{ '--team-color': team.color }"></span>
          <strong class="overflow-hidden text-ellipsis whitespace-nowrap text-[9px] font-semibold text-[#605e58]">{{ displayTeamName(team) }}</strong>
        </div>
        <div class="stat-values flex flex-wrap justify-end gap-x-2.5 gap-y-[5px] text-[7px] tracking-[0.3px] whitespace-nowrap text-[#a09e97]">
          <template v-for="stats in teamStats.filter((item) => item.teamId === team.id)" :key="stats.teamId">
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.offensiveRebounds }}</b> {{ t('activity.oreb') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.defensiveRebounds }}</b> {{ t('activity.dreb') }}</span>
            <span v-if="stats.legacyRebounds"><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.legacyRebounds }}</b> {{ t('activity.reb') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.assists }}</b> {{ t('activity.ast') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.turnovers }}</b> {{ t('activity.to') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.fouls }}</b> {{ t('activity.fouls') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.blocks }}</b> {{ t('activity.blk') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.steals }}</b> {{ t('activity.stl') }}</span>
            <span><b class="mr-0.5 text-[9px] text-[#5c5a54]">{{ stats.missedShots }}</b> {{ t('activity.missed') }}</span>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
