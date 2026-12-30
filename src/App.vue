<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import ScoringWorkspace from './features/match/ScoringWorkspace.vue'
import TeamSetupDialog from './features/team-setup/TeamSetupDialog.vue'
import UserProfileDialog from './features/profile/UserProfileDialog.vue'
import TeamScopeSelector from './features/schedule/TeamScopeSelector.vue'
import UpcomingGamesPage from './pages/UpcomingGamesPage.vue'
import { getPeriodScores, isPracticeGame, type GameAction } from './domain/game'
import type { TeamProfile } from './services/teamProfiles'
import type { ZoebasMatch } from './services/zoebasMatches'
import { useGameSession } from './composables/useGameSession'
import { rememberTeamColor } from './composables/teamColors'
import ThankYouOverlay from './features/match/ThankYouOverlay.vue'
import { useScreenWakeLock } from './composables/useScreenWakeLock'
import { usePwaUpdates } from './composables/usePwaUpdates'
import { useSupabaseConnection } from './composables/useSupabaseConnection'
import { useLocale } from './i18n/useLocale'
import { useUserProfile } from './composables/useUserProfile'
import { useAppNavigation } from './composables/useAppNavigation'
import { useAppMatchSessions } from './composables/useAppMatchSessions'
import AppNotice from './ui/AppNotice.vue'
import AppIconButton from './ui/AppIconButton.vue'
import AppTabBar from './ui/AppTabBar.vue'
import { loadUserDefaults } from './services/userDefaults'
import { reportError } from './services/logger'
import { activeServerScenario } from './services/serverScenario'
import { loadScheduleTab, saveScheduleTab } from './services/scheduleTab'
import type { TeamScope } from './composables/useTeamScope'

const { t, locale, formatPeriod } = useLocale()
const { connection } = useSupabaseConnection()
const defaultExpertMode = ref(false)
const connectionLabel = computed(() =>
  t(
    connection.value === 'online'
      ? 'app.connectionOnline'
      : connection.value === 'offline'
        ? 'app.connectionOffline'
        : 'app.connectionChecking',
  ),
)
const {
  userProfile,
  userProfileOpen,
  userProfileError,
  saveUserPreferences,
  previewProfileLocale,
  cancelUserProfileEdit,
  resetApp,
} = useUserProfile(locale, t)
onMounted(() => {
  if (userProfile.value) return
  void loadUserDefaults()
    .then((defaults) => {
      defaultExpertMode.value = defaults.expertMode
    })
    .catch((reason) => reportError('Failed to load user defaults.', reason))
})
const StatisticsPage = defineAsyncComponent(() => import('./pages/StatisticsPage.vue'))
const PracticePage = defineAsyncComponent(() => import('./pages/PracticePage.vue'))
const MatchViewerPage = defineAsyncComponent(() => import('./pages/MatchViewerPage.vue'))
const pageError = ref('')
const {
  game,
  selectedTeamId,
  selectedTeam,
  teamPlayers,
  pickerPlayers,
  canStart,
  canStartNewMatch,
  scores,
  scoreNotification,
  teamStats,
  playerFouls,
  periodTeamFouls,
  recentActions,
  pendingAction,
  pendingScorerId,
  pendingAssistId,
  pendingReboundId,
  pendingFlow,
  pendingFlowIndex,
  pendingShotLocation,
  pendingFoulType,
  pendingTurnoverType,
  editingActionId,
  lineupEditorOpen,
  startingPeriod,
  draftCourtPlayerIds,
  lineupError,
  storageError,
  matchLink,
  matchSyncStatus,
  matchSyncError,
  matchSyncConfigured,
  teamProfiles,
  rosterEditProfile,
  selectedTeamProfileIds,
  teamSetupOpen,
  teamSetupInitializing,
  canCancelTeamSetup,
  teamCatalog,
  teamCatalogLoading,
  teamCatalogError,
  teamCatalogCached,
  playerName,
  addAction,
  addOpponentScore,
  removeOpponentScore,
  selectPlayer,
  selectAssist,
  selectRebound,
  chooseFoulType,
  chooseTurnoverType,
  goToFlowStep,
  commitPendingAction,
  cancelPendingAction,
  editAction,
  undoLastAction,
  toggleGame,
  applyTeamSetup,
  saveGameRoster,
  openTeamSetup,
  cancelTeamSetup,
  openLineupEditor,
  openSubstitutionEditor,
  beginPeriod,
  toggleDraftCourtPlayer,
  saveLineup,
  cancelLineupEdit,
  markMatchFinished,
  finishLocalMatch,
  joinSharedMatch,
} = useGameSession(computed(() => userProfile.value?.expertMode ?? false))
const hasCurrentGame = computed(() => {
  if (matchLink.value) return !matchLink.value.finished
  return !game.localFinishedAt && (game.period !== undefined || game.actions.length > 0)
})
// A running practice game only exists on this device, so the landing page gets it from the local session.
const openPracticeGame = computed(() => {
  if (!hasCurrentGame.value || matchLink.value || !isPracticeGame(game)) return null
  return {
    homeTeam: game.teams[0].name,
    awayTeam: game.teams[1].name,
    awayClub: game.teams[1].club ?? null,
    homeScore: scores.value[0]?.points ?? 0,
    awayScore: scores.value[1]?.points ?? 0,
    startTime: game.matchInfo?.startTime ?? '',
  }
})
const {
  viewerMatchId,
  rosterEditing,
  statisticsOpen,
  practiceOpen,
  homeOpen,
  practiceSetup,
  thankYou,
  openStatistics,
  openSchedule,
  openPracticePage,
  startPractice,
  cancelSetup,
  showThankYou,
  closeThankYou,
  openRosterEditor,
  activeNavigationTab,
  navigationVisible,
  scheduleLandingVisible,
} = useAppNavigation({
  userProfile,
  userProfileOpen,
  hasCurrentGame,
  getThankYouTeams: () =>
    game.teams.map((team, index) => ({
      id: team.id,
      name: team.name,
      ...(team.club || team.zoebas ? { club: team.club ?? 'Zoebas' } : {}),
      points: scores.value[index]?.points ?? 0,
    })),
  openTeamSetup,
  cancelTeamSetup,
  clearPageError: () => {
    pageError.value = ''
  },
})
const scoringMode = computed(
  () =>
    game.gameStarted &&
    !homeOpen.value &&
    !practiceOpen.value &&
    !statisticsOpen.value &&
    !viewerMatchId.value &&
    !teamSetupOpen.value &&
    !rosterEditing.value &&
    !userProfileOpen.value,
)
const statisticsDetailOpen = ref(false)
const statisticsBackRequest = ref(0)
const canSimulateServer = import.meta.env.DEV
const statisticsTestTeamsActive = ref(
  canSimulateServer && (activeServerScenario() !== null || loadScheduleTab() === 'test'),
)

function showStatisticsTestTeams() {
  saveScheduleTab('test')
  statisticsTestTeamsActive.value = true
  if (activeServerScenario() !== 'public-statistics') {
    const url = new URL(window.location.href)
    url.searchParams.set('serverScenario', 'public-statistics')
    window.location.assign(url)
  }
}

function showStatisticsRealTeams(scope: TeamScope) {
  saveScheduleTab(scope === 'all' ? 'all' : 'mine')
  statisticsTestTeamsActive.value = false
  if (activeServerScenario()) {
    const url = new URL(window.location.href)
    url.searchParams.delete('serverScenario')
    window.location.assign(url)
  }
}

watch(statisticsOpen, (open) => {
  if (!open) statisticsDetailOpen.value = false
})
const topbarBackVisible = computed(
  () =>
    statisticsDetailOpen.value ||
    practiceOpen.value ||
    !!viewerMatchId.value ||
    rosterEditing.value ||
    (!homeOpen.value && (practiceSetup.value || !teamSetupOpen.value || canCancelTeamSetup.value)),
)

function goBack() {
  if (statisticsDetailOpen.value && statisticsOpen.value) {
    statisticsBackRequest.value += 1
  } else if (practiceOpen.value) {
    practiceOpen.value = false
  } else if (viewerMatchId.value) {
    viewerMatchId.value = null
  } else if (rosterEditing.value) {
    rosterEditing.value = false
  } else if (teamSetupOpen.value) {
    cancelSetup()
  } else if (!homeOpen.value) {
    homeOpen.value = true
  }
}
const { sharedInitialGame, sharedInitialError, joinSession } = useAppMatchSessions({
  game,
  matchLink,
  teamPlayers,
  userProfile,
  hasCurrentGame,
  pageError,
  matchSyncError,
  homeOpen,
  joinSharedMatch,
  openRosterEditor,
})
const wakeLockStatus = useScreenWakeLock(
  computed(() => game.gameStarted && (userProfile.value?.keepScreenAwake ?? true)),
)
const updateBlocked = computed(() => game.gameStarted)
const { updateAvailable, offlineSetupError, updateApp } = usePwaUpdates(updateBlocked)
const homeCourtPlayers = computed(() =>
  game.players.filter((player) => player.teamId === game.teams[0].id && player.isOnCourt),
)
const periodScores = computed(() => getPeriodScores(game))
const nextPeriodLabel = computed(() => {
  const period = (game.period ?? 1) + 1
  return formatPeriod(period, game.youth ?? false, true)
})

async function finishCurrentMatch() {
  if (matchLink.value) statisticsOpen.value = true
  else if (window.confirm(t('sessions.finishLocalConfirm')) && (await finishLocalMatch())) showThankYou(true)
}

function updateTeamColor(teamId: string, color: string) {
  const team = game.teams.find((item) => item.id === teamId)
  if (!team || team.zoebas) return
  team.color = color
  rememberTeamColor(team.name, color)
}

function handleEditAction(action: GameAction) {
  editAction(action)
}

async function saveTeamSetup(
  profiles: TeamProfile[],
  profileIds: [string, string],
  match: ZoebasMatch | null,
  manualOpponentName: string,
  manualStart: string,
  opponentClub: string,
) {
  if (
    !(await applyTeamSetup(
      profiles,
      profileIds,
      match,
      manualOpponentName,
      manualStart,
      practiceSetup.value,
      opponentClub,
    ))
  )
    return
  practiceSetup.value = false
}

function saveRoster(profile: TeamProfile) {
  if (saveGameRoster(profile)) rosterEditing.value = false
}
</script>

<template>
  <main
    class="app-shell mx-auto w-[calc(100%-4rem)] max-w-[70rem] max-sm:w-[calc(100%-2rem)] max-sm:max-w-120 max-xs:w-[calc(100%-1.5rem)]!"
    :class="{
      'game-live': game.gameStarted,
      'has-tab-bar': navigationVisible,
      'scoring-live': scoringMode,
    }"
  >
    <header
      v-if="!scheduleLandingVisible && !scoringMode"
      class="topbar flex h-14 items-center justify-end max-sm:h-12"
      :class="{ 'topbar-statistics': statisticsOpen, 'topbar-subpage': topbarBackVisible }"
    >
      <AppIconButton
        v-if="topbarBackVisible"
        class="topbar-back-button !size-8"
        :aria-label="t('roles.back')"
        :title="t('roles.back')"
        @click="goBack"
      >
        <svg
          class="size-4 fill-none stroke-current"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="1.8"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m14 5-7 7 7 7M7 12h11" />
        </svg>
      </AppIconButton>
      <div v-if="statisticsOpen" class="topbar-statistics-title">
        <h1>{{ t('statistics.title') }}</h1>
        <TeamScopeSelector
          :allow-test-games="canSimulateServer"
          :test-games-active="statisticsTestTeamsActive"
          @select-test="showStatisticsTestTeams"
          @select-scope="showStatisticsRealTeams"
        />
      </div>
      <div class="topbar-right flex items-center gap-4.5 max-xs:gap-2.5">
        <span
          v-if="!teamSetupOpen && !homeOpen"
          class="offline-indicator flex items-center gap-2 text-xs text-[#66645e] max-xs:text-2xs"
        >
          <span
            class="size-2 rounded-full bg-[#56a574]"
            :class="matchLink || matchSyncStatus !== 'local' ? `sync-dot-${matchSyncStatus}` : ''"
          ></span>
          {{ matchLink || matchSyncStatus !== 'local' ? t(`sync.status.${matchSyncStatus}`) : t('app.savedLocally') }}
        </span>
        <button
          class="avatar relative grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-[#ffe3d7] text-xs font-bold text-[#795f45] max-xs:size-7 max-xs:shrink-0 max-xs:basis-7"
          type="button"
          :aria-label="`${userProfile?.name ? `${t('app.profile')}: ${userProfile.name}` : t('app.profile')}. ${connectionLabel}`"
          :title="`${t('app.profile')} · ${connectionLabel}`"
          @click="userProfileOpen = true"
        >
          {{ userProfile?.name.trim().charAt(0).toLocaleUpperCase() || '?' }}
          <span
            class="profile-connection-dot absolute -right-px -top-px size-2 rounded-full bg-[#aaa89f]"
            :class="connection === 'online' ? '!bg-[#3a9d4a]' : connection === 'offline' ? '!bg-[#c65a51]' : ''"
            aria-hidden="true"
          ></span>
        </button>
      </div>
    </header>

    <AppNotice v-if="storageError" tone="error" role="alert">{{ storageError }}</AppNotice>
    <AppNotice v-if="pageError" tone="error" role="alert">{{ pageError }}</AppNotice>
    <AppNotice v-if="sharedInitialError" tone="error" role="alert">{{ sharedInitialError }}</AppNotice>
    <AppNotice v-if="!matchLink && matchSyncError" tone="error" role="alert">{{ matchSyncError }}</AppNotice>
    <AppNotice v-if="offlineSetupError" tone="error" role="alert">{{ t('userProfile.offlineSetupError') }}</AppNotice>
    <AppNotice v-if="wakeLockStatus === 'unsupported' || wakeLockStatus === 'error'" tone="error" role="status">
      {{ t(wakeLockStatus === 'unsupported' ? 'userProfile.screenWakeUnsupported' : 'userProfile.screenWakeError') }}
    </AppNotice>
    <AppNotice v-if="updateAvailable" tone="error" role="status">
      {{ t('userProfile.updateAvailable') }}
      <span v-if="updateBlocked">{{ t('userProfile.updateAfterGame') }}</span>
      <button v-else type="button" class="text-button" @click="updateApp">{{ t('userProfile.updateNow') }}</button>
    </AppNotice>
    <UserProfileDialog
      v-if="userProfileOpen"
      :profile="userProfile"
      :error="userProfileError"
      :connection="connection"
      :connection-label="connectionLabel"
      :default-expert-mode="defaultExpertMode"
      @cancel="cancelUserProfileEdit"
      @save="saveUserPreferences"
      @locale-change="previewProfileLocale"
      @reset="resetApp"
    />

    <StatisticsPage
      v-if="statisticsOpen && !userProfileOpen"
      :match-link="matchLink"
      :sync-status="matchSyncStatus"
      :current-team-id="game.catalogTeamId"
      :configured="matchSyncConfigured"
      :has-current-game="hasCurrentGame"
      :current-match-id="matchLink?.matchId ?? null"
      :test-teams-active="statisticsTestTeamsActive"
      :back-request="statisticsBackRequest"
      @finished="markMatchFinished"
      @match-completed="showThankYou(false)"
      @detail-open="statisticsDetailOpen = $event"
    />

    <PracticePage
      v-else-if="practiceOpen && userProfile && !userProfileOpen"
      :configured="matchSyncConfigured"
      :has-current-game="hasCurrentGame"
      :display-name="userProfile.name"
      @start="startPractice"
    />

    <MatchViewerPage
      v-else-if="viewerMatchId && userProfile && !userProfileOpen"
      :key="viewerMatchId"
      :match-id="viewerMatchId"
    />

    <UpcomingGamesPage
      v-else-if="homeOpen && userProfile && !userProfileOpen"
      :configured="matchSyncConfigured"
      :has-current-game="hasCurrentGame"
      :practice-game="openPracticeGame"
      :display-name="userProfile.name"
      :profile-initial="userProfile.name.trim().charAt(0).toLocaleUpperCase() || '?'"
      :connection="connection"
      :connection-label="connectionLabel"
      :current-match-id="matchLink?.matchId ?? null"
      @resume="homeOpen = false"
      @join="joinSession"
      @view="viewerMatchId = $event"
      @practice="openPracticePage"
      @settings="userProfileOpen = true"
      @test-mode-change="statisticsTestTeamsActive = $event"
    />

    <TeamSetupDialog
      v-else-if="
        userProfile && !userProfileOpen && teamSetupOpen && !teamSetupInitializing && !statisticsOpen && !rosterEditing
      "
      :profiles="teamProfiles"
      :selected-profile-ids="selectedTeamProfileIds"
      :catalog-teams="teamCatalog"
      :catalog-loading="teamCatalogLoading"
      :catalog-error="teamCatalogError"
      :catalog-cached="teamCatalogCached"
      :local-only="!practiceSetup"
      :practice="practiceSetup"
      :can-cancel="practiceSetup || canCancelTeamSetup"
      :error="storageError"
      home
      @cancel="cancelSetup"
      @save="saveTeamSetup"
    />

    <div v-else-if="teamSetupInitializing" class="team-setup-loading panel" role="status">
      {{ t('teamSetup.preparing') }}
    </div>

    <TeamSetupDialog
      v-else-if="rosterEditing && rosterEditProfile && !userProfileOpen"
      :profiles="teamProfiles"
      :selected-profile-ids="selectedTeamProfileIds"
      :catalog-teams="teamCatalog"
      :catalog-loading="teamCatalogLoading"
      :catalog-error="teamCatalogError"
      :roster-profile="rosterEditProfile"
      :roster-club="game.teams[0]?.club ?? (game.teams[0]?.zoebas ? 'Zoebas' : null)"
      :require-on-court="(game.period ?? 0) > 0"
      :error="storageError"
      can-cancel
      home
      @cancel="rosterEditing = false"
      @save-roster="saveRoster"
    />

    <ScoringWorkspace
      v-else-if="!userProfileOpen && !statisticsOpen"
      :game="game"
      :scores="scores"
      :score-notification="scoreNotification"
      :period-scores="periodScores"
      :can-start="canStart"
      :can-start-new-match="canStartNewMatch"
      :match-id="matchLink?.matchId ?? null"
      :match-finished="matchLink?.finished ?? false"
      :shared-initial-game="sharedInitialGame"
      :home-court-players="homeCourtPlayers"
      :player-fouls="playerFouls"
      :period-team-fouls="periodTeamFouls"
      :selected-team-id="selectedTeamId"
      :selected-team="selectedTeam"
      :team-players="teamPlayers"
      :expert-mode="userProfile?.expertMode ?? false"
      :recent-actions="recentActions"
      :team-stats="teamStats"
      :player-name="playerName"
      :pending-action="pendingAction"
      :pending-flow="pendingFlow"
      :pending-flow-index="pendingFlowIndex"
      :picker-players="pickerPlayers"
      :pending-scorer-id="pendingScorerId"
      :pending-assist-id="pendingAssistId"
      :pending-rebound-id="pendingReboundId"
      :editing-action-id="editingActionId"
      :pending-foul-type="pendingFoulType"
      :pending-turnover-type="pendingTurnoverType"
      :pending-shot-location="pendingShotLocation"
      :lineup-editor-open="lineupEditorOpen"
      :draft-court-player-ids="draftCourtPlayerIds"
      :next-period-label="nextPeriodLabel"
      :starting-period="startingPeriod"
      :lineup-error="lineupError"
      @team-color-change="updateTeamColor"
      @toggle-game="toggleGame"
      @new-match="homeOpen = true"
      @next-period="beginPeriod"
      @finish-match="finishCurrentMatch"
      @open-lineup-editor="openLineupEditor"
      @open-roster-editor="openRosterEditor"
      @add-action="addAction"
      @opponent-score="addOpponentScore"
      @edit-action="handleEditAction"
      @edit-substitution="openSubstitutionEditor"
      @remove-opponent-score="removeOpponentScore"
      @undo="undoLastAction"
      @cancel-pending-action="cancelPendingAction"
      @go-to-step="goToFlowStep"
      @select-player="selectPlayer"
      @select-assist="selectAssist"
      @select-rebound="selectRebound"
      @update:shot-location="pendingShotLocation = $event"
      @select-foul-type="chooseFoulType"
      @select-turnover-type="chooseTurnoverType"
      @finish-action="commitPendingAction"
      @cancel-lineup="cancelLineupEdit"
      @save-lineup="saveLineup"
      @toggle-court-player="toggleDraftCourtPlayer"
    />

    <AppTabBar
      v-if="navigationVisible"
      :active-tab="activeNavigationTab"
      @open-schedule="openSchedule"
      @open-statistics="openStatistics"
    />

    <ThankYouOverlay v-if="thankYou" :teams="thankYou.teams" @done="closeThankYou" />
  </main>
</template>
