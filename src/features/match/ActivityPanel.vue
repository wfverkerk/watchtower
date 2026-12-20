<script setup lang="ts">
import { computed } from 'vue'
import { getActionTranslation } from '../../i18n/actionLabel'
import { getIntlLocale, isAppLocale, useLocale } from '../../i18n/useLocale'
import { isFoulCoachId, type GameAction, type RecentAction, type Team, type TeamStats } from '../../domain/game'
import type { MatchTimelineEvent } from '../../domain/matchTimeline'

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
  if (action.type === 'rebound' || action.type === 'offensive_rebound' || action.type === 'defensive_rebound') return 'REB'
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
  if (action.type === 'score') return 'text-[#397f4c] bg-[#e4f3e7]'
  if (action.type === 'missed_shot') return 'text-[#c65a51] bg-[#fff8f4]'
  if (action.type === 'assist') return 'text-[#80579b] bg-[#eceef2]'
  return 'text-[#77756f] bg-[#f2f1ed]'
}
</script>

<template>
  <section class="panel activity-panel min-h-112 p-[1.375rem_1.4375rem] max-sm:min-h-0 max-sm:p-[1.1875rem_1.0625rem]">
    <div class="section-title flex items-start justify-between">
      <div>
        <p class="eyebrow mb-1">{{ t('activity.heading') }}</p>
        <h2>{{ mockupLabels ? 'Game timeline' : t('activity.recent') }} <span class="count ml-1 inline-grid h-5 min-w-5 place-items-center rounded-full bg-[#f2f1ed] align-[2px] text-2xs text-[#85827b]">{{ activityItems.length }}</span></h2>
      </div>
      <div class="activity-header-actions flex items-center gap-2.5">
        <button v-if="!readOnly" class="text-button activity-undo whitespace-nowrap" :disabled="!canUndo" @click="emit('undo')">
          <span aria-hidden="true">↶</span><span class="activity-undo-label m-0 text-inherit align-baseline">{{ t('app.undo') }}</span>
        </button>
        <span class="activity-mark grid size-6 place-items-center rounded-full border border-line text-xs text-muted" aria-hidden="true">↗</span>
      </div>
    </div>

    <TransitionGroup v-show="activityItems.length" tag="div" name="activity" class="activity-list mt-3 max-h-100 min-h-44 overflow-y-auto">
      <template v-for="entry in activityItems" :key="`${entry.kind}-${entry.kind === 'action' ? entry.item.action.id : entry.item.id}`">
      <div v-if="entry.kind === 'action'" class="activity-row flex min-h-11 items-center gap-2 border-b border-[#30343c]" :class="{ 'activity-away': entry.item.action.teamId === teams[1]?.id, 'activity-linked-score': !!entry.item.assistName }" :style="{ '--activity-color': teams.find((team) => team.id === entry.item.action.teamId)?.color ?? 'var(--muted)' }">
        <template v-for="item in [entry.item]" :key="item.action.id">
        <span class="activity-dot size-2 shrink-0 rounded-full bg-[var(--activity-color,var(--muted))]"></span>
        <span class="activity-action-icon grid size-6 shrink-0 place-items-center rounded-md font-display text-2xs font-bold" :class="[actionIconClass(item.action), { 'activity-missed-icon': item.action.type === 'missed_shot' }]" aria-hidden="true">{{ actionIcon(item.action) }}</span>
        <svg v-if="item.assistName" class="activity-assist-link" viewBox="0 0 30 32" aria-hidden="true">
          <path d="M4 1v14c0 5 3 8 8 8h13m-6-5 6 5-6 5" />
        </svg>
        <div class="activity-description activity-action-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-2xs [&_span]:text-[#97958e]">
          <strong class="timeline-flow overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#47453f]">
            <span class="timeline-action">{{ actionSummaryLabel(item) }}</span>
            <span class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="isCoachAction(item.action)" class="activity-coach-marker mr-1 inline-block min-w-6 rounded bg-[#fff0e8] px-1 py-0.5 text-center font-display text-2xs font-bold text-[#c65a31]" :title="t('picker.coach')">C</span>
            <span v-if="timelinePlayerNumber(item.action)" class="timeline-jersey-number">{{ timelinePlayerNumber(item.action) }}</span>
            <span class="timeline-player">{{ timelinePlayer(item.action) }}</span>
            <span v-if="item.personalFoulNumber" class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="item.personalFoulNumber" class="timeline-foul-number">P{{ item.personalFoulNumber }}</span>
          </strong>
          <div v-if="item.assistName" class="timeline-linked-assist">
            <span class="activity-assist-icon" aria-hidden="true">A</span>
            <strong>{{ t('controls.assist') }}</strong>
            <span class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="item.assistPlayerId && playerNumber?.(item.assistPlayerId)" class="timeline-jersey-number">{{ playerNumber(item.assistPlayerId) }}</span>
            <span class="timeline-player assist-attribution">{{ displayPlayerName(item.assistName) }}</span>
          </div>
        </div>
        <time class="text-2xs text-[#aaa8a1]">{{ actionTime(item.action.createdAt) }}</time>
        <button
          class="activity-edit"
          v-if="!readOnly && item.action.playerId !== null"
          :aria-label="t('activity.editAction', { player: actionPlayer(item.action), action: actionLabel(item) })"
          :title="t('activity.editAction', { player: actionPlayer(item.action), action: actionLabel(item) })"
          @click="emit('edit-action', item.action)"
        >{{ mockupLabels ? 'edit' : '✎' }}</button>
        <button
          v-else-if="!readOnly && item.action.type === 'score'"
          class="activity-edit"
          :aria-label="t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', { team: actionPlayer(item.action), count: item.action.value })"
          :title="t(item.action.value === 1 ? 'activity.removeOpponentPoint' : 'activity.removeOpponentScore', { team: actionPlayer(item.action), count: item.action.value })"
          @click="emit('remove-opponent-score', item.action)"
        >{{ mockupLabels ? 'edit' : '×' }}</button>
        </template>


      </div>
      <div v-else class="activity-row flex min-h-11 items-center gap-2 border-b border-[#30343c]" :class="{ 'activity-period': entry.item.type !== 'substitution' }" :style="{ '--activity-color': entry.item.type === 'substitution' ? teams[0]?.color : 'var(--muted)' }">
        <span class="activity-dot size-2 shrink-0 rounded-full" :class="entry.item.type === 'substitution' ? 'bg-[var(--activity-color)]' : 'bg-orange'"></span>
        <span class="activity-action-icon grid size-6 shrink-0 place-items-center rounded-md bg-[#f2f1ed] font-display text-2xs font-bold text-[#77756f]" aria-hidden="true">{{ entry.item.type === 'substitution' ? 'SUB' : '◷' }}</span>
        <div class="activity-description flex min-w-0 flex-1 flex-col gap-0.5 [&_span]:text-2xs [&_span]:text-[#97958e]">
          <strong v-if="entry.item.type !== 'substitution'" class="overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#47453f]">{{ t(entry.item.type === 'period_start' ? 'activity.periodStart' : 'activity.periodEnd', { period: formatPeriod(entry.item.period, youth) }) }}</strong>
          <div v-else class="timeline-substitution">
            <span v-if="entry.item.out.length" class="timeline-substitution-out">
              <template v-for="player in entry.item.out" :key="`out-${player.id}`">
                <span v-if="player.jerseyNumber" class="timeline-jersey-number">{{ player.jerseyNumber }}</span>
                <span class="timeline-player">{{ displayPlayerName(player.name) }}</span>
              </template>
            </span>
            <span v-if="entry.item.out.length && entry.item.in.length" class="timeline-chevron" aria-hidden="true">›</span>
            <span v-if="entry.item.in.length" class="timeline-substitution-in">
              <template v-for="player in entry.item.in" :key="`in-${player.id}`">
                <span v-if="player.jerseyNumber" class="timeline-jersey-number">{{ player.jerseyNumber }}</span>
                <span class="timeline-player">{{ displayPlayerName(player.name) }}</span>
              </template>
            </span>
          </div>
        </div>
        <time class="text-2xs text-[#aaa8a1]">{{ actionTime(entry.item.createdAt) }}</time>
      </div>
      </template>
    </TransitionGroup>
    <div v-if="!activityItems.length" class="empty-state flex min-h-44 flex-col items-center justify-center gap-1.5 text-[#a09e97]">
      <div class="empty-icon mb-1 grid size-8 place-items-center rounded-full bg-[#f7f6f3] text-xl text-[#aaa79f]">◎</div>
      <strong class="text-2xs font-semibold text-[#77756e]">{{ t('activity.emptyTitle') }}</strong>
      <span class="text-2xs">{{ t('activity.emptyDescription') }}</span>
    </div>

    <div v-if="!hideStats" class="divider my-4 h-px bg-line"></div>
    <div v-if="!hideStats" class="stats-heading flex items-center justify-between">
      <p class="eyebrow m-0">{{ t('activity.stats') }}</p>
      <span class="text-3xs font-bold tracking-[0.8px] text-[#78bb8b]">{{ t('activity.live') }}</span>
    </div>
    <div v-if="!hideStats" class="team-stats mt-2.5">
      <div v-for="team in teams" :key="team.id" class="team-stat-row flex min-h-8 items-center justify-between gap-2.5 border-b border-[#30343c]">
        <div class="team-stat-name flex min-w-0 items-center gap-2">
          <span class="team-dot size-2 shrink-0 rounded-full bg-[var(--team-color)]" :style="{ '--team-color': team.color }"></span>
          <strong class="overflow-hidden text-ellipsis whitespace-nowrap text-2xs font-semibold text-[#5c5a54]">{{ displayTeamName(team) }}</strong>
        </div>
        <div class="stat-values flex flex-wrap justify-end gap-x-2.5 gap-y-[5px] text-3xs tracking-[0.3px] whitespace-nowrap text-[#a09e97]">
          <template v-for="stats in teamStats.filter((item) => item.teamId === team.id)" :key="stats.teamId">
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.offensiveRebounds }}</b> {{ t('activity.oreb') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.defensiveRebounds }}</b> {{ t('activity.dreb') }}</span>
            <span v-if="stats.legacyRebounds"><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.legacyRebounds }}</b> {{ t('activity.reb') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.assists }}</b> {{ t('activity.ast') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.turnovers }}</b> {{ t('activity.to') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.fouls }}</b> {{ t('activity.fouls') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.blocks }}</b> {{ t('activity.blk') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.steals }}</b> {{ t('activity.stl') }}</span>
            <span><b class="mr-0.5 text-2xs text-[#5c5a54]">{{ stats.missedShots }}</b> {{ t('activity.missed') }}</span>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style>
.activity-edit {
  width: 1.875rem;
  height: 1.875rem;
  flex-shrink: 0;
  border: 1px solid #eeece7;
  border-radius: 6px;
  color: #77756e;
  background: #ffffff;
  font-size: 0.8125rem;
}

.activity-edit:hover {
  border-color: #d9d5cd;
  color: var(--orange);
  background: #fff8f4;
}

.activity-edit {
  border-color: var(--line);
  background: var(--control);
}

.activity-edit:hover {
  background: var(--hover);
}

.activity-panel .activity-row {
  border-color: #30343c;
}

.activity-panel .assist-attribution {
  color: #c7a6df;
}

.activity-panel .activity-coach-marker {
  color: #ffad86;
  background: #422d28;
}

.activity-panel .empty-state,
.activity-panel .empty-state strong {
  color: var(--muted);
}

.scoring-live .activity-panel.panel {
  min-height: 0;
  width: calc(100% + 1.875rem);
  margin: 0 -0.9375rem;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: var(--page);
}

.scoring-live .activity-panel .section-title {
  position: relative;
  align-items: center;
  justify-content: center;
  min-height: 3.25rem;
  padding: 0.75rem 1.25rem;
  border-bottom: 0;
  background: var(--page);
}

.scoring-live .activity-panel .section-title > div:first-child {
  text-align: center;
}

.scoring-live .activity-panel .eyebrow,
.scoring-live .activity-panel .activity-mark,
.scoring-live .activity-panel .count,
.scoring-live .activity-panel .activity-undo-label {
  display: none;
}

.scoring-live .activity-panel h2 {
  color: #ffffff;
  font-family: 'Barlow', sans-serif;
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: 0;
}

.scoring-live .activity-panel .text-button {
  color: var(--ink-soft);
}

.scoring-live .activity-panel .activity-header-actions {
  position: absolute;
  right: 14px;
}

.scoring-live .activity-panel .activity-undo {
  opacity: 0;
}

.scoring-live .activity-panel .activity-undo:focus-visible {
  opacity: 1;
}

.scoring-live .activity-panel .activity-list {
  min-height: 0;
  max-height: none;
  margin-top: 0;
  overflow: visible;
}

.scoring-live .activity-panel .activity-row {
  min-height: 4.9375rem;
  gap: 0.875rem;
  padding: 0.625rem 1.25rem;
  border: 0;
}

.scoring-live .activity-panel .activity-dot {
  display: none;
}

.scoring-live .activity-panel .activity-action-icon {
  width: 3.125rem;
  height: 3.125rem;
  border: 0;
  border-radius: 10px;
  color: var(--page) !important;
  background: #f6ae2d;
  font-family: 'Barlow', sans-serif;
  font-size: 1.5rem;
  font-weight: 700;
}

.scoring-live .activity-panel .activity-missed-icon {
  opacity: .5;
}

.scoring-live .activity-panel .activity-away .activity-action-icon,
.scoring-live .activity-panel .activity-away .activity-assist-icon {
  background: var(--blue);
}

.scoring-live .activity-panel .activity-away .timeline-jersey-number {
  color: var(--blue) !important;
}

.scoring-live .activity-panel .activity-period .activity-action-icon {
  color: var(--page);
  background: var(--ink-soft);
}

.scoring-live .activity-panel .activity-action-description {
  flex-direction: row;
  align-items: center;
}

.scoring-live .activity-panel .activity-linked-score {
  position: relative;
  min-height: 6.5rem;
  align-items: flex-start;
}

.scoring-live .activity-panel .activity-linked-score .activity-action-icon {
  margin-top: 0.125rem;
}

.scoring-live .activity-panel .activity-assist-link {
  position: absolute;
  top: 61px;
  left: 45px;
  width: 1.875rem;
  height: 2rem;
  fill: none;
  stroke: #f6ae2d;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.scoring-live .activity-panel .activity-away .activity-assist-link {
  stroke: var(--blue);
}

.scoring-live .activity-panel .activity-linked-score .activity-action-description {
  flex-direction: column;
  align-items: stretch;
  gap: 0.5rem;
  padding-top: 0.4375rem;
}

.scoring-live .activity-panel .timeline-substitution {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.875rem;
  overflow: hidden;
  white-space: nowrap;
}

.scoring-live .activity-panel .timeline-substitution-out,
.scoring-live .activity-panel .timeline-substitution-in {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 0.875rem;
}

.scoring-live .activity-panel .timeline-substitution-out {
  opacity: .5;
}

.scoring-live .activity-panel .timeline-substitution-in .timeline-player {
  color: #ffffff !important;
}

.scoring-live .activity-panel .timeline-linked-assist {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-left: 1.875rem;
  color: var(--ink-soft);
  font-family: 'Barlow', sans-serif;
  font-size: 1rem;
}

.scoring-live .activity-panel .activity-assist-icon {
  display: grid;
  width: 2.125rem;
  height: 2.125rem;
  flex: 0 0 34px;
  place-items: center;
  border-radius: 8px;
  color: var(--page) !important;
  background: #f6ae2d;
  font-family: 'Barlow', sans-serif;
  font-size: 1.0625rem !important;
  font-weight: 700;
}

.scoring-live .activity-panel .timeline-flow {
  display: flex;
  width: 100%;
  min-width: 0;
  align-items: center;
  gap: 0.875rem;
  font-family: 'Barlow', sans-serif;
  font-size: 1.25rem;
}

.scoring-live .activity-panel .timeline-action {
  color: #ffffff !important;
  font-size: 1.25rem !important;
  font-weight: 700;
}

.scoring-live .activity-panel .timeline-chevron {
  flex: 0 0 auto;
  color: #ffffff !important;
  font-size: 1.625rem !important;
}

.scoring-live .activity-panel .timeline-player {
  min-width: 0;
  overflow: hidden;
  color: #ffffff !important;
  font-size: 1.25rem !important;
  font-weight: 400;
  text-overflow: ellipsis;
}

.scoring-live .activity-panel .timeline-jersey-number {
  margin-right: -0.4375rem;
  color: #f6ae2d !important;
  font-size: 1.25rem !important;
  font-weight: 700;
}

.scoring-live .activity-panel .timeline-flow .assist-attribution {
  font-size: 1.25rem !important;
}

.scoring-live .activity-panel .timeline-foul-number {
  flex: 0 0 auto;
  padding: 0.1875rem 0.3125rem;
  border-radius: 4px;
  color: var(--page) !important;
  background: #db5461;
  font-family: 'Barlow', sans-serif;
  font-size: 0.875rem !important;
  font-weight: 700;
}

.scoring-live .activity-panel .activity-description strong {
  color: #ffffff;
  font-size: 1.25rem;
  font-weight: 600;
}

.scoring-live .activity-panel .activity-description span,
.scoring-live .activity-panel time {
  color: var(--muted);
  font-family: 'Barlow', sans-serif;
  font-size: 1rem;
}

.scoring-live .activity-panel .activity-edit {
  width: 4rem;
  height: 3.125rem;
  border-radius: 8px;
  border-color: #f6ca83;
  color: var(--page);
  background: #f6ca83;
  font-size: 1rem;
  font-weight: 600;
}

.scoring-live .activity-panel .team-stats,
.scoring-live .activity-panel .stats-heading,
.scoring-live .activity-panel > .divider {
  display: none;
}

.scoring-live .activity-panel .empty-state {
  min-height: 6.875rem;
  color: var(--muted);
  background: var(--page);
}

.scoring-live .activity-panel .empty-state strong {
  color: var(--ink-soft);
}

@media (max-width: 43.75rem) {
  .game-live .activity-panel {
    padding: 0.9375rem 0.75rem;
  }

  .scoring-live .activity-panel.panel {
    width: calc(100% + 1.125rem);
    margin-inline: -0.5625rem;
  }
}

@media (orientation: landscape) and (pointer: coarse), (orientation: landscape) and (max-height: 37.5rem) {
  .game-live .activity-panel {
    min-height: 0;
  }
}
</style>
