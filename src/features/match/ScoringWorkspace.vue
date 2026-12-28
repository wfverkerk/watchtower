<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useLocale } from '../../i18n/useLocale'
import type { EventFlowStep } from '../../domain/eventFlow'
import type { MatchTimelineEvent } from '../../domain/matchTimeline'
import AppIconButton from '../../ui/AppIconButton.vue'
import type {
  FoulType,
  GameAction,
  GameState,
  Player,
  RecentAction,
  ShotLocation,
  StatType,
  Team,
  TeamStats,
  TurnoverType,
} from '../../domain/game'
import ActivityPanel from './ActivityPanel.vue'
import FoulMarker from './FoulMarker.vue'
import GameControls from './GameControls.vue'
import LineupDialog from './LineupDialog.vue'
import PlayerPickerDialog from './PlayerPickerDialog.vue'
import Scoreboard from './Scoreboard.vue'

type Score = { id: string; points: number }
type ScoreNotification = { id: number; teamId: string; value: 1 | 2 | 3 }
type PeriodScore = { period: number; scores: Score[] }
type PendingAction = { type: StatType; value: number }

const props = defineProps<{
  game: GameState
  scores: Score[]
  scoreNotification: ScoreNotification | null
  periodScores: PeriodScore[]
  canStart: boolean
  canStartNewMatch: boolean
  matchId: string | null
  matchFinished: boolean
  sharedInitialGame: GameState | null
  homeCourtPlayers: Player[]
  playerFouls: Record<string, number>
  periodTeamFouls: Record<string, number>
  selectedTeamId: string
  selectedTeam: Team
  teamPlayers: Player[]
  expertMode: boolean
  recentActions: RecentAction[]
  teamStats: TeamStats[]
  playerName: (playerId: string) => string
  pendingAction: PendingAction | null
  pendingFlow: EventFlowStep[]
  pendingFlowIndex: number
  pickerPlayers: Player[]
  pendingScorerId: string
  pendingAssistId: string | 'none' | null
  pendingReboundId: string | 'opponent' | 'none' | null
  editingActionId: string | null
  pendingFoulType: FoulType | null
  pendingTurnoverType: TurnoverType
  pendingShotLocation: ShotLocation | null
  lineupEditorOpen: boolean
  draftCourtPlayerIds: string[]
  nextPeriodLabel: string
  startingPeriod: boolean
  lineupError: string
}>()

const emit = defineEmits<{
  back: []
  'team-color-change': [teamId: string, color: string]
  'toggle-game': []
  'new-match': []
  'next-period': []
  'finish-match': []
  'open-lineup-editor': []
  'open-roster-editor': []
  'add-action': [type: StatType, value?: number]
  'opponent-score': [value: 1 | 2 | 3]
  'edit-action': [action: GameAction]
  'edit-substitution': [event: MatchTimelineEvent]
  'remove-opponent-score': [action: GameAction]
  undo: []
  'cancel-pending-action': []
  'go-to-step': [index: number]
  'select-player': [playerId: string]
  'select-assist': [playerId: string | 'none']
  'select-rebound': [playerId: string | 'opponent' | 'none']
  'update:shot-location': [location: ShotLocation]
  'select-foul-type': [foulType: FoulType]
  'select-turnover-type': [turnoverType: TurnoverType]
  'finish-action': []
  'cancel-lineup': []
  'save-lineup': []
  'toggle-court-player': [playerId: string]
}>()

const { t, displayPlayerName, displayTeamName } = useLocale()
const LiveMatchPage = defineAsyncComponent(() => import('../../pages/LiveMatchPage.vue'))
const localScoreNotice = computed(() => !!props.matchId)
const timelineVisible = ref(true)

function playerJerseyNumber(playerId: string) {
  return props.game.players.find((player) => player.id === playerId)?.jerseyNumber ?? ''
}
</script>

<template>
  <p v-if="localScoreNotice" class="statistics-hint">{{ t('sessions.localScoreNotice') }}</p>
  <div class="content-grid" :class="{ 'timeline-hidden': !timelineVisible }">
    <AppIconButton
      class="timeline-toggle"
      variant="scoring"
      :aria-controls="'game-timeline-panel'"
      :aria-expanded="timelineVisible"
      :aria-label="t(timelineVisible ? 'activity.hideTimeline' : 'activity.showTimeline')"
      :title="t(timelineVisible ? 'activity.hideTimeline' : 'activity.showTimeline')"
      @click="timelineVisible = !timelineVisible"
    >
      <svg class="timeline-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
        <template v-if="!timelineVisible">
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.5" />
        </template>
        <template v-else>
          <path
            d="m3 3 18 18M10.6 6.2A11.2 11.2 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-2.1 2.6M6.1 7.1C3.8 8.8 2.5 12 2.5 12s3.5 6 9.5 6c1.6 0 3-.4 4.2-1"
          />
        </template>
      </svg>
    </AppIconButton>
    <div class="scoring-main">
      <div
        class="game-header"
        :class="{ 'game-header-sticky': game.gameStarted || (game.period !== undefined && game.period > 0) }"
      >
        <Scoreboard
          mockup-labels
          :teams="game.teams"
          :scores="scores"
          :score-notification="scoreNotification"
          :game-started="game.gameStarted"
          :match-finished="matchFinished || !!game.localFinishedAt"
          :can-finish-match="(game.period ?? 0) > 0 || game.actions.length > 0"
          :can-start="canStart"
          :can-start-new-match="canStartNewMatch"
          :period="game.period"
          :period-scores="periodScores"
          :youth="game.youth ?? false"
          :team-fouls="periodTeamFouls"
          :back-label="t('roles.backToGames')"
          @back="emit('back')"
          @team-color-change="(teamId, color) => emit('team-color-change', teamId, color)"
          @toggle-game="emit('toggle-game')"
          @new-match="emit('new-match')"
          @next-period="emit('next-period')"
          @finish-match="emit('finish-match')"
        />
        <section
          v-if="game.gameStarted || (game.period !== undefined && game.period > 0)"
          class="court-lineup panel"
          :aria-label="t('picker.fieldPlayers')"
        >
          <ul class="court-lineup-players" tabindex="0">
            <li v-for="player in homeCourtPlayers" :key="player.id">
              <span class="court-lineup-number">{{ player.jerseyNumber || '—' }}</span>
              <span>{{ displayPlayerName(player.name) }}</span>
              <FoulMarker :count="playerFouls[player.id] ?? 0" />
            </li>
          </ul>
          <button
            class="lineup-change-button"
            type="button"
            :aria-label="t('controls.substitutions')"
            :title="t('controls.substitutions')"
            @click="emit('open-lineup-editor')"
          >
            <span aria-hidden="true">⇄</span>
          </button>
        </section>
      </div>

      <GameControls
        v-if="!game.localFinishedAt"
        mockup-labels
        :expert-mode="expertMode"
        :team-id="selectedTeamId"
        :team-players="teamPlayers"
        :game-started="game.gameStarted || matchFinished"
        :can-start="canStart"
        :awaiting-first-period="game.period === 0"
        @edit-roster="emit('open-roster-editor')"
        @edit-lineup="emit('open-lineup-editor')"
        @add-action="(type, value) => emit('add-action', type, value)"
        @opponent-score="emit('opponent-score', $event)"
      />
      <LiveMatchPage
        v-if="matchId && sharedInitialGame"
        :key="matchId"
        :match-id="matchId"
        :initial-game="sharedInitialGame"
        embedded
      />
    </div>
    <ActivityPanel
      id="game-timeline-panel"
      v-show="timelineVisible"
      mockup-labels
      :player-number="playerJerseyNumber"
      :teams="game.teams"
      :recent-actions="recentActions"
      :timeline="game.timeline ?? []"
      :youth="game.youth ?? false"
      :team-stats="teamStats"
      :player-name="playerName"
      :can-undo="game.actions.length > 0"
      :player-fouls="playerFouls"
      :read-only="!!game.localFinishedAt"
      @edit-action="emit('edit-action', $event)"
      @edit-substitution="emit('edit-substitution', $event)"
      @remove-opponent-score="emit('remove-opponent-score', $event)"
      @undo="emit('undo')"
    />
  </div>

  <PlayerPickerDialog
    v-if="pendingAction"
    :action="pendingAction"
    :flow="pendingFlow"
    :step-index="pendingFlowIndex"
    :team-name="displayTeamName(selectedTeam)"
    :players="pickerPlayers"
    :scorer-id="pendingScorerId"
    :assist-player-id="pendingAssistId"
    :rebound-id="pendingReboundId"
    :editing="editingActionId !== null"
    :foul-type="pendingFoulType"
    :turnover-type="pendingTurnoverType"
    :shot-location="pendingShotLocation"
    :player-fouls="playerFouls"
    @cancel="emit('cancel-pending-action')"
    @go-to-step="emit('go-to-step', $event)"
    @select-player="emit('select-player', $event)"
    @select-assist="emit('select-assist', $event)"
    @select-rebound="emit('select-rebound', $event)"
    @update:shot-location="emit('update:shot-location', $event)"
    @select-foul-type="emit('select-foul-type', $event)"
    @select-turnover-type="emit('select-turnover-type', $event)"
    @finish="emit('finish-action')"
  />
  <LineupDialog
    v-if="lineupEditorOpen"
    :team-name="displayTeamName(selectedTeam)"
    :players="teamPlayers"
    :selected-player-ids="draftCourtPlayerIds"
    :period-label="startingPeriod ? nextPeriodLabel : undefined"
    :error="lineupError"
    :player-fouls="playerFouls"
    @cancel="emit('cancel-lineup')"
    @save="emit('save-lineup')"
    @toggle="emit('toggle-court-player', $event)"
  />
</template>
