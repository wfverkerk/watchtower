<script setup lang="ts">
import ScorerRoleDialog from '../features/schedule/ScorerRoleDialog.vue'
import ScheduleSide from '../features/schedule/ScheduleSide.vue'
import ScheduleGameCard from '../features/schedule/ScheduleGameCard.vue'
import FavoriteTeamEditor from '../features/schedule/FavoriteTeamEditor.vue'
import ScheduleDayList from '../features/schedule/ScheduleDayList.vue'
import AppButton from '../ui/AppButton.vue'
import AppCard from '../ui/AppCard.vue'
import AppNotice from '../ui/AppNotice.vue'
import StatusBadge from '../ui/StatusBadge.vue'
import { ref, toRef } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import { useUpcomingGames } from '../composables/useUpcomingGames'
import { useLocale } from '../i18n/useLocale'
import type { SessionStatus } from '../services/sharedMatch'
import { activeServerScenario, serverScenarioDescription, serverScenarioNames, type ServerScenarioName } from '../services/serverScenario'
import { useScheduleSessionActions } from '../composables/useScheduleSessionActions'
import type { MatchSession } from '../services/sharedMatch'
import { loadScheduleTab, saveScheduleTab } from '../services/scheduleTab'
import { trackUsage } from '../services/usageAnalytics'

export type OpenPracticeGame = { homeTeam: string; awayTeam: string; awayClub?: string | null; homeScore: number; awayScore: number; startTime: string }

const props = defineProps<{
  configured: boolean
  hasCurrentGame: boolean
  displayName: string
  currentMatchId: string | null
  practiceGame?: OpenPracticeGame | null
}>()
const emit = defineEmits<{
  resume: []
  join: [id: string, side: 'home' | 'away', game?: ScheduleGame]
  view: [id: string]
  statistics: [game: ScheduleGame, session: MatchSession]
  practice: []
}>()
const { t, locale } = useLocale()
// The game whose role is being chosen. Without a session nobody has started it yet; a viewer then opens the session without a scorer.
const zoebasClubName = 'Zoebas'
const serverScenario = activeServerScenario()
const canSimulateServer = import.meta.env.DEV
const storedTab = loadScheduleTab()
const testMode = ref(canSimulateServer && (serverScenario !== null || storedTab === 'test'))
trackUsage('screen_view', { screen: 'schedule' })
const {
  error, scheduleError, loading, now, lastRefresh, schedule, allSessions, mode, editing, draftFavorites, favoriteSections, showMine,
  openGames, upcomingDays, historyDays, allDraftSelected,
  sessionForGame, isCurrentGame, canPick, isLiveGame, isReadyGame, isExpandedDay, refresh,
  selectAll, selectMine, startEditing, toggleDraft, pickAllTeams, clearTeams, saveMyTeams,
} = useUpcomingGames({
  configured: toRef(props, 'configured'),
  hasCurrentGame: toRef(props, 'hasCurrentGame'),
  currentMatchId: toRef(props, 'currentMatchId'),
  testMode,
  initialMode: storedTab === 'mine' || storedTab === 'all' ? storedTab : undefined,
})
const {
  roleGame, roleBusy, checking, trackedSide,
  tapGame, chooseViewer, chooseScorer,
} = useScheduleSessionActions({
  displayName: toRef(props, 'displayName'),
  hasCurrentGame: toRef(props, 'hasCurrentGame'),
  error,
  t,
  emit,
  sessionForGame,
  isCurrentGame,
  refresh,
})

function showRealGames(mode: 'mine' | 'all') {
  saveScheduleTab(mode)
  if (serverScenario) {
    const url = new URL(window.location.href)
    url.searchParams.delete('serverScenario')
    window.location.assign(url)
    return
  }
  testMode.value = false
  if (mode === 'mine') selectMine()
  else selectAll()
}

function showTestGames() {
  if (!canSimulateServer) return
  saveScheduleTab('test')
  testMode.value = true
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

function openMatchStatistics(game: ScheduleGame) {
  const session = sessionForGame(game)
  if (session) emit('statistics', game, session)
}

function loggingStartedLabel(game: ScheduleGame) {
  const timestamp = sessionForGame(game)?.loggingStartedAt
  if (!timestamp) return undefined
  return t('sessions.loggingStarted', {
    date: new Date(timestamp).toLocaleString(locale.value, { dateStyle: 'long', timeStyle: 'medium' }),
  })
}

</script>

<template>
  <section class="sessions-page grid gap-4 pb-8">
    <div class="landing-toggle inline-flex justify-self-center gap-0.5 rounded-full border border-line p-[3px]" role="group" :aria-label="t('sessions.myTeams')">
      <button type="button" class="ui-segmented-button" :class="{ 'is-active': !testMode && mode === 'mine' }" :data-selected="!testMode && mode === 'mine'" :aria-pressed="!testMode && mode === 'mine'" data-usage-screen="schedule" data-usage-action="schedule_tab_mine" @click="showRealGames('mine')">{{ t('sessions.myTeams') }}</button>
      <button type="button" class="ui-segmented-button" :class="{ 'is-active': !testMode && mode === 'all' }" :data-selected="!testMode && mode === 'all'" :aria-pressed="!testMode && mode === 'all'" data-usage-screen="schedule" data-usage-action="schedule_tab_all" @click="showRealGames('all')">{{ t('sessions.allTeams') }}</button>
      <button v-if="canSimulateServer" type="button" class="ui-segmented-button" :class="{ 'is-active': testMode }" :data-selected="testMode" :aria-pressed="testMode" data-usage-screen="schedule" data-usage-action="schedule_tab_test" @click="showTestGames">{{ t('sessions.testGames') }}</button>
    </div>
    <AppNotice v-if="!configured" tone="error">{{ t('sync.notConfigured') }}</AppNotice>
    <AppNotice v-if="error" tone="error" role="alert">{{ t('sessions.loadError') }}: {{ error }}</AppNotice>
    <p v-if="checking" class="statistics-hint" role="status">{{ t('roles.checking') }}</p>
    <AppNotice v-if="scheduleError" tone="error" role="alert">{{ t('sessions.scheduleError') }}: {{ scheduleError }}</AppNotice>
    <AppNotice v-if="testMode && serverScenario" tone="info" role="status">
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
    <details v-if="testMode && canSimulateServer" class="server-diagnostics panel p-3 text-[12px]">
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
    <AppCard v-if="testMode || (!serverScenario && !testMode)">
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
        :time-title="loggingStartedLabel(game)"
        clickable
        :disabled="!canPick(game)"
        @select="tapGame(game)"
      >
        <StatusBadge v-if="isReadyGame(game)" status="ready">{{ t('sessions.status.ready') }}</StatusBadge>
        <StatusBadge v-else-if="sessionForGame(game) && !isLiveGame(game)" :status="sessionForGame(game)!.status">{{ statusLabel(sessionForGame(game)!.status) }}</StatusBadge>
      </ScheduleGameCard>
    </AppCard>
    <ScheduleDayList
      v-if="!serverScenario || testMode"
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
        <ScheduleGameCard :game="game" mode="history" :time-title="loggingStartedLabel(game)">
          <button
            v-if="sessionForGame(game)?.status === 'final'"
            type="button"
            class="stats-label has-stats justify-self-start rounded-full border-0 bg-[#d5e8d4] px-2.5 py-0.5 text-xs font-bold text-[#1f5a1a]"
            data-usage-screen="schedule"
            data-usage-action="match_statistics_open"
            @click="openMatchStatistics(game)"
          >{{ t('sessions.watchtowerVersion') }}</button>
          <span
            v-else
            class="stats-label justify-self-start rounded-full px-2.5 py-0.5 text-xs font-bold"
            :class="game.hasStats ? 'has-stats bg-[#d5e8d4] text-[#1f5a1a]' : 'no-stats bg-line text-inherit'"
          >{{ game.hasStats ? t('sessions.withStats') : t('sessions.withoutStats') }}</span>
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
