<script setup lang="ts">
import ScorerRoleDialog from './ScorerRoleDialog.vue'
import ScheduleSide from './ScheduleSide.vue'
import ScheduleGameCard from './ScheduleGameCard.vue'
import FavoriteTeamEditor from './FavoriteTeamEditor.vue'
import ScheduleDayList from './ScheduleDayList.vue'
import AppButton from './ui/AppButton.vue'
import AppCard from './ui/AppCard.vue'
import AppNotice from './ui/AppNotice.vue'
import StatusBadge from './ui/StatusBadge.vue'
import { errorMessage } from '../domain/guards'
import { ref, toRef } from 'vue'
import { gameStartMs, type ScheduleGame } from '../domain/schedule'
import { createInitialGameState, type GameState } from '../domain/game'
import { useUpcomingGames } from '../composables/useUpcomingGames'
import { isZoebasName, withStartingColors } from '../composables/teamColors'
import { useLocale } from '../i18n/useLocale'
import { joinMatchSession, openScheduleSession, transferMatchScorer, type SessionStatus } from '../services/sharedMatch'
import { loadMatchScorers } from '../services/statistics'
import { openVideoReplaySession } from '../services/videoReplay'
import { activeServerScenario, serverScenarioDescription, serverScenarioNames, type ServerScenarioName } from '../services/serverScenario'

export type OpenPracticeGame = { homeTeam: string; awayTeam: string; awayClub?: string | null; homeScore: number; awayScore: number; startTime: string }

const props = defineProps<{
  configured: boolean
  hasCurrentGame: boolean
  displayName: string
  currentMatchId: string | null
  practiceGame?: OpenPracticeGame | null
  replayUnlocked?: boolean
}>()
const emit = defineEmits<{
  resume: []
  join: [id: string, side: 'home' | 'away', game?: ScheduleGame]
  view: [id: string]
  practice: []
}>()
const { t, locale } = useLocale()
// The game whose role is being chosen. Without a session nobody has started it yet; a viewer then opens the session without a scorer.
const roleGame = ref<{ game: ScheduleGame; sessionId: string | null } | null>(null)
const roleBusy = ref(false)
const checking = ref(false)
const zoebasClubName = 'Zoebas'
const serverScenario = activeServerScenario()
const canSimulateServer = import.meta.env.DEV
const {
  error, scheduleError, loading, now, lastRefresh, schedule, allSessions, mode, editing, draftFavorites, favoriteSections, showMine,
  openGames, upcomingDays, historyDays, allDraftSelected,
  sessionForGame, isCurrentGame, canPick, isLiveGame, isReadyGame, isExpandedDay, refresh,
  selectAll, selectMine, startEditing, toggleDraft, pickAllTeams, clearTeams, saveMyTeams,
} = useUpcomingGames({
  configured: toRef(props, 'configured'),
  hasCurrentGame: toRef(props, 'hasCurrentGame'),
  currentMatchId: toRef(props, 'currentMatchId'),
})

function trackedSide(game: ScheduleGame): 'home' | 'away' | null {
  const home = isZoebasName(game.homeClub) || isZoebasName(game.homeTeam)
  const away = isZoebasName(game.awayClub) || isZoebasName(game.awayTeam)
  return home === away ? null : home ? 'home' : 'away'
}

function scheduleGameState(game: ScheduleGame): GameState {
  const state = createInitialGameState()
  return {
    ...state,
    teams: withStartingColors(
      { id: 'home', name: game.homeTeam, ...(game.homeClub ? { club: game.homeClub } : {}), zoebas: isZoebasName(game.homeClub) || isZoebasName(game.homeTeam) },
      { id: 'away', name: game.awayTeam, ...(game.awayClub ? { club: game.awayClub } : {}), zoebas: isZoebasName(game.awayClub) || isZoebasName(game.awayTeam) },
    ),
    players: [],
    matchInfo: { id: game.id, date: game.date, startTime: game.startTime, venue: game.venue, startsAt: new Date(gameStartMs(game)).toISOString() },
  }
}

// The first scorer opens the session for a scheduled game and becomes its scorer; later joiners get the same session back.
async function startScheduleSession(game: ScheduleGame, side: 'home' | 'away') {
  error.value = ''
  try {
    const joined = await openScheduleSession(game.id, scheduleGameState(game), props.displayName)
    await transferMatchScorer(joined.link.matchId)
    emit('join', joined.link.matchId, trackedSide(game) ?? side, game)
    await refresh()
  } catch (reason) {
    console.error('Failed to open the scheduled session.', reason)
    error.value = claimMessage(reason)
  }
}

function claimMessage(reason: unknown) {
  const message = errorMessage(reason)
  if (message.includes('several scorers')) return t('roles.claimMultiple')
  if (message.includes('not possible')) return t('roles.claimFailed')
  return message
}

async function startVideoReplay(game: ScheduleGame) {
  if (roleBusy.value || props.hasCurrentGame) return
  roleBusy.value = true
  error.value = ''
  try {
    const replay = await openVideoReplaySession(scheduleGameState(game), props.displayName)
    await transferMatchScorer(replay.matchId)
    emit('join', replay.matchId, trackedSide(game) ?? 'home', game)
  } catch (reason) {
    console.error('Failed to start video replay.', reason)
    error.value = errorMessage(reason)
  } finally {
    roleBusy.value = false
  }
}

// Tapping your own running game resumes it. Any other open game first finds out whether it already has a scorer:
// then you can only watch, otherwise you choose between scoring and watching.
async function tapGame(game: ScheduleGame) {
  if (isCurrentGame(game)) { emit('resume'); return }
  if (checking.value) return
  error.value = ''
  const session = sessionForGame(game)
  if (!session) {
    roleGame.value = { game, sessionId: null }
    return
  }
  checking.value = true
  try {
    // Joining only gives read access; the role is decided afterwards.
    const joined = await joinMatchSession(session.id, props.displayName)
    const info = await loadMatchScorers(session.id)
    if (!info.scorerId) roleGame.value = { game, sessionId: session.id }
    else if (info.scorerId === joined.link.trackerId) emit('join', session.id, trackedSide(game) ?? 'home', game)
    else emit('view', session.id)
  } catch (reason) {
    console.error('Failed to open the game.', reason)
    error.value = errorMessage(reason)
  } finally {
    checking.value = false
  }
}

async function chooseViewer() {
  const target = roleGame.value
  if (!target || roleBusy.value) return
  roleBusy.value = true
  error.value = ''
  try {
    // Opening the session creates it without a scorer, so the viewer can follow until someone scores.
    const sessionId = target.sessionId
      ?? (await openScheduleSession(target.game.id, scheduleGameState(target.game), props.displayName)).link.matchId
    roleGame.value = null
    emit('view', sessionId)
  } catch (reason) {
    console.error('Failed to open the game for viewing.', reason)
    error.value = errorMessage(reason)
  } finally {
    roleBusy.value = false
  }
}

async function chooseScorer(side: 'home' | 'away') {
  const target = roleGame.value
  if (!target || roleBusy.value) return
  roleBusy.value = true
  try {
    if (target.sessionId) {
      await transferMatchScorer(target.sessionId)
      emit('join', target.sessionId, trackedSide(target.game) ?? side, target.game)
    } else {
      await startScheduleSession(target.game, side)
    }
  } catch (reason) {
    console.error('Failed to become the scorer.', reason)
    error.value = claimMessage(reason)
  } finally {
    roleGame.value = null
    roleBusy.value = false
  }
}

function statusLabel(status: SessionStatus) {
  return t(`sessions.status.${status}`)
}

function formatDay(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, { weekday: 'long', day: 'numeric', month: 'long' })
}

function selectServerScenario(name: ServerScenarioName | '') {
  const url = new URL(window.location.href)
  if (name) url.searchParams.set('serverScenario', name)
  else url.searchParams.delete('serverScenario')
  window.location.assign(url)
}

</script>

<template>
  <section class="sessions-page grid gap-4 pb-8">
    <div class="landing-toggle inline-flex justify-self-center gap-0.5 rounded-full border border-line p-[3px]" role="group" :aria-label="t('sessions.myTeams')">
      <button type="button" class="ui-segmented-button" :class="{ 'is-active': mode === 'mine' }" :data-selected="mode === 'mine'" :aria-pressed="mode === 'mine'" @click="selectMine">{{ t('sessions.myTeams') }}</button>
      <button type="button" class="ui-segmented-button" :class="{ 'is-active': mode === 'all' }" :data-selected="mode === 'all'" :aria-pressed="mode === 'all'" @click="selectAll">{{ t('sessions.allTeams') }}</button>
    </div>
    <AppNotice v-if="!configured" tone="error">{{ t('sync.notConfigured') }}</AppNotice>
    <AppNotice v-if="error" tone="error" role="alert">{{ t('sessions.loadError') }}: {{ error }}</AppNotice>
    <p v-if="checking" class="statistics-hint" role="status">{{ t('roles.checking') }}</p>
    <AppNotice v-if="scheduleError" tone="error" role="alert">{{ t('sessions.scheduleError') }}: {{ scheduleError }}</AppNotice>
    <AppNotice v-if="serverScenario" tone="info" role="status">
      {{ t('diagnostics.simulatedServer') }}: {{ serverScenarioDescription(serverScenario) }}
    </AppNotice>
    <FavoriteTeamEditor
      v-if="editing"
      :title="t('sessions.pickMyTeams')"
      :sections="favoriteSections"
      :selected="draftFavorites"
      :all-selected="allDraftSelected"
      :select-all-label="t('sessions.selectAllTeams')"
      :deselect-all-label="t('sessions.deselectAllTeams')"
      :save-label="t('sessions.saveMyTeams')"
      @select="toggleDraft"
      @select-all="pickAllTeams"
      @deselect-all="clearTeams"
      @save="saveMyTeams"
    />
    <template v-if="!editing">
    <details v-if="!openGames.length" class="server-diagnostics panel p-3 text-[12px]">
      <summary class="cursor-pointer font-bold">{{ t('diagnostics.title') }}</summary>
      <dl class="mt-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
        <dt>{{ t('diagnostics.source') }}</dt><dd>{{ serverScenario ? serverScenarioDescription(serverScenario) : t('diagnostics.liveServer') }}</dd>
        <dt>{{ t('diagnostics.scheduleCount') }}</dt><dd>{{ schedule.length }}</dd>
        <dt>{{ t('diagnostics.sessionCount') }}</dt><dd>{{ allSessions.length }}</dd>
        <dt>{{ t('diagnostics.openCount') }}</dt><dd>{{ openGames.length }}</dd>
        <dt>{{ t('diagnostics.currentTime') }}</dt><dd>{{ new Date(now).toLocaleString() }}</dd>
        <dt>{{ t('diagnostics.lastRefresh') }}</dt><dd>{{ lastRefresh ? new Date(lastRefresh).toLocaleString() : t('diagnostics.notYet') }}</dd>
        <dt>{{ t('diagnostics.loading') }}</dt><dd>{{ loading ? t('diagnostics.yes') : t('diagnostics.no') }}</dd>
      </dl>
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <AppButton :disabled="loading" @click="refresh">{{ t('sessions.refresh') }}</AppButton>
        <label v-if="canSimulateServer" class="match-sync-field">{{ t('diagnostics.simulate') }}
          <select :value="serverScenario ?? ''" @change="selectServerScenario(($event.target as HTMLSelectElement).value as ServerScenarioName | '')">
            <option value="">{{ t('diagnostics.realServer') }}</option>
            <option v-for="name in serverScenarioNames" :key="name" :value="name">{{ name }} · {{ serverScenarioDescription(name) }}</option>
          </select>
        </label>
      </div>
    </details>
    <AppCard>
      <p v-if="!openGames.length && !practiceGame" class="statistics-hint">{{ t('sessions.openEmpty') }}</p>
      <div v-if="!openGames.length && !practiceGame" class="session-actions flex flex-wrap gap-2">
        <AppButton variant="primary" :disabled="hasCurrentGame" @click="emit('practice')">{{ t('sessions.practiceStart') }}</AppButton>
      </div>
      <article v-if="practiceGame" class="session-row schedule-game is-live practice-open-game relative grid gap-1.5 border-t border-line py-3.5">
        <button type="button" class="schedule-open-trigger grid w-full cursor-pointer gap-1.5 border-0 bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:rounded-[inherit] after:content-['']" @click="emit('resume')">
          <span class="schedule-match grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,1fr)] items-center gap-3">
            <ScheduleSide :team="practiceGame.homeTeam" :club="zoebasClubName" />
            <span class="schedule-center grid min-w-0 items-center justify-items-center gap-1 self-center text-center break-anywhere">
              <span class="schedule-venue text-[0.9em] opacity-75">{{ t('sessions.practiceBadge') }}</span>
              <span class="schedule-score is-live inline-flex animate-[live-score-pulse_1.6s_ease-in-out_infinite] flex-col items-center rounded-xl bg-[#e5484d] px-3.5 py-1 text-[2em] leading-[1.2] text-white motion-reduce:animate-none">
                <span>{{ practiceGame.homeScore }} – {{ practiceGame.awayScore }}</span>
                <span class="live-score-label text-[0.4em] font-bold tracking-[0.08em] uppercase">{{ statusLabel('live') }}</span>
              </span>
              <time class="schedule-time is-small text-[0.9em] leading-normal">{{ practiceGame.startTime }}</time>
            </span>
            <ScheduleSide :team="practiceGame.awayTeam" :club="practiceGame.awayClub" />
          </span>
        </button>
      </article>
      <ScheduleGameCard
        v-for="game in openGames"
        :key="game.id"
        :game="{ ...game, homeScore: sessionForGame(game)?.homeScore ?? game.homeScore, awayScore: sessionForGame(game)?.awayScore ?? game.awayScore }"
        :live="isLiveGame(game)"
        :live-label="statusLabel('live')"
        clickable
        :disabled="!canPick(game)"
        @select="tapGame(game)"
      >
        <StatusBadge v-if="isReadyGame(game)" status="ready">{{ t('sessions.status.ready') }}</StatusBadge>
        <StatusBadge v-else-if="sessionForGame(game) && !isLiveGame(game)" :status="sessionForGame(game)!.status">{{ statusLabel(sessionForGame(game)!.status) }}</StatusBadge>
        <span v-else-if="!sessionForGame(game) && !canPick(game)" class="statistics-hint">{{ t('sessions.opensBefore') }}</span>
      </ScheduleGameCard>
    </AppCard>
    <ScheduleDayList
      :title="t('sessions.upcomingTitle')"
      :days="upcomingDays"
      :empty="t('sessions.upcomingEmpty')"
      :format-day="formatDay"
      :expanded="isExpandedDay"
    >
      <template #game="{ game }">
        <ScheduleGameCard :game="game" mode="upcoming" />
      </template>
    </ScheduleDayList>
    <ScheduleDayList
      :title="t('sessions.historyTitle')"
      :days="historyDays"
      :empty="t('sessions.historyEmpty')"
      :format-day="formatDay"
    >
      <template #game="{ game }">
        <ScheduleGameCard :game="game" mode="history">
          <span class="stats-label justify-self-start rounded-full px-2.5 py-0.5 text-xs font-bold" :class="game.hasStats ? 'has-stats bg-[#d5e8d4] text-[#1f5a1a]' : 'no-stats bg-line text-inherit'">{{ game.hasStats ? t('sessions.withStats') : t('sessions.withoutStats') }}</span>
          <div
            v-if="replayUnlocked && game.homeScore !== null && game.awayScore !== null"
            class="session-actions flex flex-wrap gap-2"
          >
            <AppButton
              variant="primary"
              :disabled="roleBusy || hasCurrentGame"
              @click="startVideoReplay(game)"
            >{{ t('videoReplay.start') }}</AppButton>
          </div>
        </ScheduleGameCard>
      </template>
    </ScheduleDayList>
    </template>
    <div v-if="!editing && showMine" class="session-actions my-teams-change mt-4 flex flex-wrap gap-2">
      <AppButton @click="startEditing">{{ t('sessions.changeMyTeams') }}</AppButton>
    </div>
    <ScorerRoleDialog
      v-if="roleGame"
      :home-name="roleGame.game.homeTeam"
      :away-name="roleGame.game.awayTeam"
      :home-club="roleGame.game.homeClub"
      :away-club="roleGame.game.awayClub"
      :home-logo-url="roleGame.game.homeLogoUrl"
      :away-logo-url="roleGame.game.awayLogoUrl"
      :tracked-side="trackedSide(roleGame.game)"
      :busy="roleBusy"
      @view="chooseViewer"
      @scorer="chooseScorer"
      @cancel="roleGame = null"
    />
  </section>
</template>
