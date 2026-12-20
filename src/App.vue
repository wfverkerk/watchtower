<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import ActivityPanel from './features/match/ActivityPanel.vue'
import FoulMarker from './features/match/FoulMarker.vue'
import GameControls from './features/match/GameControls.vue'
import LineupDialog from './features/match/LineupDialog.vue'
import PlayerPickerDialog from './features/match/PlayerPickerDialog.vue'
import Scoreboard from './features/match/Scoreboard.vue'
import TeamSetupDialog from './features/team-setup/TeamSetupDialog.vue'
import UserProfileDialog from './features/profile/UserProfileDialog.vue'
import UpcomingGamesPage from './pages/UpcomingGamesPage.vue'
import { errorMessage } from './domain/guards'
import { getPeriodScores, isPracticeGame, parseGameState, type GameAction, type GameState } from './domain/game'
import type { ScheduleGame } from './domain/schedule'
import type { TeamProfile } from './services/teamProfiles'
import { loadUserProfile, saveUserProfile as persistUserProfile, type UserProfile } from './services/userProfile'
import { resetLocalData } from './services/resetLocalData'
import { clearDurableStorage } from './services/durableStorage'
import type { ZoebasMatch } from './services/zoebasMatches'
import { loadSharedGame } from './services/sharedMatch'
import { useGameSession } from './composables/useGameSession'
import { rememberTeamColor } from './composables/teamColors'
import ThankYouOverlay from './features/match/ThankYouOverlay.vue'
import { useScreenWakeLock } from './composables/useScreenWakeLock'
import { useSupabaseConnection } from './composables/useSupabaseConnection'
import { isAppLocale, saveLocale, useLocale } from './i18n/useLocale'
import AppNotice from './ui/AppNotice.vue'
import type { MatchSession } from './services/sharedMatch'
import { trackUsage } from './services/usageAnalytics'

const { t, locale, displayTeamName, displayPlayerName, formatPeriod } = useLocale()
const { connection } = useSupabaseConnection()
const connectionLabel = computed(() => t(connection.value === 'online'
  ? 'app.connectionOnline'
  : connection.value === 'offline' ? 'app.connectionOffline' : 'app.connectionChecking'))
const userProfile = ref<UserProfile | null>(null)
const userProfileOpen = ref(false)
const userProfileError = ref('')
const LiveMatchPage = defineAsyncComponent(() => import('./pages/LiveMatchPage.vue'))
const StatisticsPage = defineAsyncComponent(() => import('./pages/StatisticsPage.vue'))
const MatchStatisticsPage = defineAsyncComponent(() => import('./pages/MatchStatisticsPage.vue'))
const PracticePage = defineAsyncComponent(() => import('./pages/PracticePage.vue'))
const MatchViewerPage = defineAsyncComponent(() => import('./pages/MatchViewerPage.vue'))
// The session a viewer is watching; a viewer never gets a local game.
const viewerMatchId = ref<string | null>(null)
const rosterEditing = ref(false)
const statisticsOpen = ref(false)
const matchStatistics = ref<{ game: ScheduleGame; session: MatchSession } | null>(null)
const practiceOpen = ref(false)
const homeOpen = ref(true)
const scheduleView = ref<'upcoming' | 'history'>('upcoming')
const practiceSetup = ref(false)
const sharedInitialGame = ref<GameState | null>(null)
const sharedInitialError = ref('')
const onlineRefresh = ref(0)
const pageError = ref('')
try {
  userProfile.value = loadUserProfile()
  userProfileOpen.value = userProfile.value === null
  if (userProfile.value) locale.value = userProfile.value.locale
} catch (error) {
  console.error('Failed to load user preferences.', error)
  userProfileError.value = t('errors.loadUserProfile')
  userProfileOpen.value = true
}

type Theme = 'light' | 'dark'

const themeStorageKey = 'watchtower-theme'

function loadTheme(): Theme {
  try {
    return window.localStorage.getItem(themeStorageKey) === 'dark' ? 'dark' : 'light'
  } catch (error) {
    console.error('Failed to load saved theme.', error)
    return 'light'
  }
}

const theme = ref<Theme>(loadTheme())
let savedTheme = theme.value

function applyTheme() {
  document.documentElement.dataset.theme = theme.value
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme.value === 'dark' ? '#17191f' : '#f7f6f3',
  )
}

applyTheme()

function previewTheme(value: Theme) {
  theme.value = value
  applyTheme()
}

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
  beginPeriod,
  toggleDraftCourtPlayer,
  saveLineup,
  cancelLineupEdit,
  markMatchFinished,
  finishLocalMatch,
  stopScoring,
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
watch([() => matchLink.value?.matchId, onlineRefresh], async ([id], old, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  if (id !== old?.[0]) sharedInitialGame.value = null
  if (!id) { sharedInitialGame.value = null; sharedInitialError.value = ''; return }
  try {
    const data = await loadSharedGame(id)
    if (!cancelled) { sharedInitialGame.value = parseGameState(data); sharedInitialError.value = '' }
  } catch (error) {
    if (!cancelled) {
      console.error('Failed to load the live match.', error)
      sharedInitialError.value = errorMessage(error)
    }
  }
}, { immediate: true })
function refreshOnlineData() { onlineRefresh.value++ }
onMounted(() => window.addEventListener('online', refreshOnlineData))
onUnmounted(() => window.removeEventListener('online', refreshOnlineData))
const wakeLockStatus = useScreenWakeLock(computed(() =>
  game.gameStarted && (userProfile.value?.keepScreenAwake ?? true),
))
const updateAvailable = ref(false)
const offlineSetupError = ref(false)
const updateBlocked = computed(() => game.gameStarted)
let updateActivated = false
let updateRequested = false
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | undefined

onMounted(() => {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) {
    console.error('Service workers are unavailable; offline startup cannot be prepared.')
    offlineSetupError.value = true
    return
  }
  updateServiceWorker = registerSW({
    onNeedRefresh() { updateAvailable.value = true },
    onNeedReload() {
      updateActivated = true
      if (updateRequested && !updateBlocked.value) window.location.reload()
      else updateAvailable.value = true
    },
    onOfflineReady() { offlineSetupError.value = false },
    onRegisterError(error) {
      console.error('Failed to register the offline app.', error)
      offlineSetupError.value = true
    },
    onRegisteredSW(_url, registration) {
      const installing = registration?.installing
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'redundant' && !registration?.active) {
          console.error('Failed to install the offline app.')
          offlineSetupError.value = true
        }
      })
    },
  })
})

async function updateApp() {
  if (updateBlocked.value || !updateServiceWorker) return
  try {
    if (updateActivated) {
      window.location.reload()
      return
    }
    updateRequested = true
    await updateServiceWorker(true)
  } catch (error) {
    updateRequested = false
    console.error('Failed to update the offline app.', error)
    offlineSetupError.value = true
  }
}
const homeCourtPlayers = computed(() => game.players.filter((player) =>
  player.teamId === game.teams[0].id && player.isOnCourt,
))
function playerJerseyNumber(playerId: string) {
  return game.players.find((player) => player.id === playerId)?.jerseyNumber ?? ''
}
const periodScores = computed(() => getPeriodScores(game))
const nextPeriodLabel = computed(() => {
  const period = (game.period ?? 1) + 1
  return formatPeriod(period, game.youth ?? false, true)
})

async function joinSession(id: string, side: 'home' | 'away' = 'home', scheduledGame?: ScheduleGame) {
  if (!userProfile.value) return
  pageError.value = ''
  try {
    if (!hasCurrentGame.value) {
      if (await joinSharedMatch(id, userProfile.value.name, side)) {
        if (scheduledGame) {
          const metadata = scheduledGame.kind === 'result' || scheduledGame.kind === 'program' ? scheduledGame : null
          if (metadata) {
            for (const [index, team] of game.teams.entries()) {
              const scheduleSide = index === 0 ? side : side === 'home' ? 'away' : 'home'
              const club = scheduleSide === 'home' ? metadata.homeClub : metadata.awayClub
              if (club) team.club = club
            }
          }
        }
        homeOpen.value = false
        if (!game.gameStarted && !teamPlayers.value.length) openRosterEditor()
      } else pageError.value = matchSyncError.value
    }
  } catch (error) {
    console.error('Failed to join session.', error)
    pageError.value = errorMessage(error)
  }
}

async function finishCurrentMatch() {
  if (matchLink.value) statisticsOpen.value = true
  else if (window.confirm(t('sessions.finishLocalConfirm')) && await finishLocalMatch()) showThankYou(true)
}

async function stopCurrentScoring() {
  if (!window.confirm(t('roles.stopScoringConfirm'))) return
  if (await stopScoring()) homeOpen.value = true
}

// The thank-you screen covers the page the scorer finished on and ends on the games overview.
const thankYou = ref<{ teams: { id: string; name: string; points: number }[]; practice: boolean } | null>(null)

function showThankYou(practice: boolean) {
  thankYou.value = {
    teams: game.teams.map((team, index) => ({ id: team.id, name: team.name, points: scores.value[index]?.points ?? 0 })),
    practice,
  }
}

function closeThankYou() {
  const practice = thankYou.value?.practice ?? false
  thankYou.value = null
  statisticsOpen.value = false
  homeOpen.value = true
  practiceOpen.value = practice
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
  if (!await applyTeamSetup(profiles, profileIds, match, manualOpponentName, manualStart, practiceSetup.value, opponentClub)) return
  practiceSetup.value = false
}

function openStatistics() {
  trackUsage('screen_view', { screen: 'team_statistics' })
  homeOpen.value = true
  matchStatistics.value = null
  practiceOpen.value = false
  viewerMatchId.value = null
  statisticsOpen.value = true
}

function openSchedule(view: 'upcoming' | 'history') {
  scheduleView.value = view
  homeOpen.value = true
  statisticsOpen.value = false
  matchStatistics.value = null
  practiceOpen.value = false
  viewerMatchId.value = null
}

function openMatchStatistics(game: ScheduleGame, session: MatchSession) {
  trackUsage('screen_view', { screen: 'match_statistics' })
  statisticsOpen.value = false
  practiceOpen.value = false
  viewerMatchId.value = null
  matchStatistics.value = { game, session }
}

function openPracticePage() {
  trackUsage('screen_view', { screen: 'practice' })
  matchStatistics.value = null
  statisticsOpen.value = false
  practiceOpen.value = true
}

function startPractice() {
  practiceOpen.value = false
  if (hasCurrentGame.value) return
  pageError.value = ''
  practiceSetup.value = true
  openTeamSetup()
  homeOpen.value = false
}

function cancelSetup() {
  if (!practiceSetup.value) {
    cancelTeamSetup()
    return
  }
  practiceSetup.value = false
  cancelTeamSetup(true)
  homeOpen.value = true
}

watch(homeOpen, (open) => {
  if (open && practiceSetup.value) {
    practiceSetup.value = false
    cancelTeamSetup(true)
  }
})

const activeNavigationTab = computed<'upcoming' | 'history' | 'statistics'>(() => {
  if (statisticsOpen.value) return 'statistics'
  if (matchStatistics.value) return 'history'
  return scheduleView.value
})
const navigationVisible = computed(() =>
  !!userProfile.value
  && !userProfileOpen.value
  && !thankYou.value
  && !rosterEditing.value
  && (homeOpen.value || statisticsOpen.value || !!matchStatistics.value),
)
const scheduleLandingVisible = computed(() =>
  homeOpen.value
  && !!userProfile.value
  && !userProfileOpen.value
  && !statisticsOpen.value
  && !practiceOpen.value
  && !viewerMatchId.value
  && !matchStatistics.value,
)

function openRosterEditor() {
  rosterEditing.value = true
  window.scrollTo(0, 0)
}

function saveRoster(profile: TeamProfile) {
  if (saveGameRoster(profile)) rosterEditing.value = false
}

function saveUserPreferences(profile: UserProfile) {
  try {
    saveLocale(profile.locale)
    persistUserProfile(profile)
    window.localStorage.setItem(themeStorageKey, theme.value)
    savedTheme = theme.value
    userProfile.value = profile
    locale.value = profile.locale
    userProfileOpen.value = false
    userProfileError.value = ''
  } catch (error) {
    console.error('Failed to save user preferences.', error)
    userProfileError.value = t('errors.saveUserProfile')
  }
}

function previewProfileLocale(value: UserProfile['locale']) {
  locale.value = value
}

function cancelUserProfileEdit() {
  userProfileOpen.value = false
  if (userProfile.value) locale.value = userProfile.value.locale
  previewTheme(savedTheme)
}

async function resetApp() {
  if (!window.confirm(t('userProfile.resetConfirm'))) return
  try {
    resetLocalData(window.localStorage)
    resetLocalData(window.sessionStorage)
    await clearDurableStorage()
    window.location.reload()
  } catch (error) {
    console.error('Failed to reset local app data.', error)
    userProfileError.value = t('userProfile.resetError')
  }
}

watch(locale, (value) => {
  const activeLocale = isAppLocale(value) ? value : 'nl'
  document.documentElement.lang = activeLocale
  document.title = t('app.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.metaDescription'))
}, { immediate: true })
</script>

<template>
  <main class="app-shell mx-auto w-[calc(100%-64px)] max-w-[1120px] max-sm:w-[calc(100%-32px)] max-sm:max-w-[480px] max-xs:w-[calc(100%-24px)]!" :class="{
    'game-live': game.gameStarted,
    'has-tab-bar': navigationVisible,
    'scoring-live': game.gameStarted && !homeOpen && !practiceOpen && !statisticsOpen && !viewerMatchId && !matchStatistics && !teamSetupOpen && !rosterEditing && !userProfileOpen,
  }">
    <header v-if="!scheduleLandingVisible" class="topbar flex h-[56px] items-center justify-end max-sm:h-[46px]">
      <div class="topbar-right flex items-center gap-[18px] max-xs:gap-2.5">
        <button class="share-match-button grid size-8 shrink-0 basis-8 place-items-center rounded-full border border-line bg-panel p-0 text-ink hover:bg-page" type="button" :aria-label="t('sessions.practiceMenu')" :title="t('sessions.practiceMenu')" data-usage-screen="schedule" data-usage-action="practice_menu" @click="openPracticePage">
          <svg class="size-4 fill-none stroke-current" stroke-width="1.7" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v3H9zM7 5.5H5v15h14v-15h-2M12 10.5v6M9 13.5h6" /></svg>
        </button>
        <span v-if="!teamSetupOpen && !homeOpen" class="offline-indicator flex items-center gap-2 text-xs text-[#66645e] max-xs:text-[10px]">
          <span class="size-[7px] rounded-full bg-[#56a574]" :class="matchLink || matchSyncStatus !== 'local' ? `sync-dot-${matchSyncStatus}` : ''"></span>
          {{ matchLink || matchSyncStatus !== 'local' ? t(`sync.status.${matchSyncStatus}`) : t('app.savedLocally') }}
        </span>
        <button class="avatar grid size-[31px] cursor-pointer place-items-center rounded-full border-0 bg-[#ffe3d7] text-xs font-bold text-[#795f45] max-xs:size-[29px] max-xs:shrink-0 max-xs:basis-[29px]" type="button" :aria-label="userProfile?.name ? `${t('app.profile')}: ${userProfile.name}` : t('app.profile')" :title="t('app.profile')" @click="userProfileOpen = true">          {{ userProfile?.name.trim().charAt(0).toLocaleUpperCase() || '?' }}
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
      :teams="teamCatalog"
      :error="userProfileError"
      :theme="theme"
      @cancel="cancelUserProfileEdit"
      @save="saveUserPreferences"
      @locale-change="previewProfileLocale"
      @theme-change="previewTheme"
      @reset="resetApp"
    />

    <MatchStatisticsPage
      v-if="matchStatistics && !userProfileOpen"
      :game="matchStatistics.game"
      :session="matchStatistics.session"
      @close="matchStatistics = null"
    />

    <StatisticsPage
      v-else-if="statisticsOpen && !userProfileOpen"
      :match-link="matchLink"
      :sync-status="matchSyncStatus"
      :current-team-id="game.catalogTeamId"
      @close="statisticsOpen = false"
      @finished="markMatchFinished"
      @match-completed="showThankYou(false)"
    />


    <PracticePage
      v-else-if="practiceOpen && userProfile && !userProfileOpen"
      :configured="matchSyncConfigured"
      :has-current-game="hasCurrentGame"
      :display-name="userProfile.name"
      @close="practiceOpen = false"
      @start="startPractice"
    />

    <MatchViewerPage
      v-else-if="viewerMatchId && userProfile && !userProfileOpen"
      :key="viewerMatchId"
      :match-id="viewerMatchId"
      @close="viewerMatchId = null"
      @settings="userProfileOpen = true"
    />

    <UpcomingGamesPage
      v-else-if="homeOpen && userProfile && !userProfileOpen"
      :configured="matchSyncConfigured"
      :has-current-game="hasCurrentGame"
      :practice-game="openPracticeGame"
      :view="scheduleView"
      :display-name="userProfile.name"
      :profile-initial="userProfile.name.trim().charAt(0).toLocaleUpperCase() || '?'"
      :current-match-id="matchLink?.matchId ?? null"
      @resume="homeOpen = false"
      @join="joinSession"
      @statistics="openMatchStatistics"
      @view="viewerMatchId = $event"
      @practice="openPracticePage"
      @settings="userProfileOpen = true"
    />

    <TeamSetupDialog
      v-else-if="userProfile && teamSetupOpen && !teamSetupInitializing && !statisticsOpen && !rosterEditing"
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

    <template v-else-if="!userProfileOpen && !statisticsOpen">
      <p v-if="matchLink" class="statistics-hint">{{ t('sessions.localScoreNotice') }}</p>
      <div class="game-header" :class="{ 'game-header-sticky': game.gameStarted || (game.period !== undefined && game.period > 0) }">
      <Scoreboard
        mockup-labels
        :teams="game.teams"
        :scores="scores"
        :score-notification="scoreNotification"
        :game-started="game.gameStarted"
        :match-finished="(matchLink?.finished ?? false) || !!game.localFinishedAt"
        :can-finish-match="(game.period ?? 0) > 0 || game.actions.length > 0"
        :can-start="canStart"
        :can-start-new-match="canStartNewMatch"
        :period="game.period"
        :period-scores="periodScores"
        :youth="game.youth ?? false"
        :team-fouls="periodTeamFouls"
        :back-label="t('roles.backToGames')"
        :settings-label="t('userProfile.editTitle')"
        @back="homeOpen = true"
        @settings="userProfileOpen = true"
        @team-color-change="updateTeamColor"
        @toggle-game="toggleGame"
        @new-match="homeOpen = true"
        @next-period="beginPeriod"
        @finish-match="finishCurrentMatch"
      />
      <section v-if="game.gameStarted || (game.period !== undefined && game.period > 0)" class="court-lineup panel" :aria-label="t('picker.fieldPlayers')">
        <ul class="court-lineup-players" tabindex="0">
          <li v-for="player in homeCourtPlayers" :key="player.id">
            <span class="court-lineup-number">{{ player.jerseyNumber || '—' }}</span>
            <span>{{ displayPlayerName(player.name) }}</span>
            <FoulMarker :count="playerFouls[player.id] ?? 0" />
          </li>
        </ul>
        <button class="lineup-change-button" type="button" :aria-label="t('controls.substitutions')" :title="t('controls.substitutions')" @click="openLineupEditor"><span aria-hidden="true">⇄</span></button>
      </section>
      </div>

    <div class="content-grid">
      <GameControls
        v-if="!game.localFinishedAt"
        mockup-labels
        :expert-mode="userProfile?.expertMode ?? false"
        :team-id="selectedTeamId"
        :team-players="teamPlayers"
        :game-started="game.gameStarted || !!matchLink?.finished"
        :can-start="canStart"
        :awaiting-first-period="game.period === 0"
        @edit-roster="openRosterEditor"
        @edit-lineup="openLineupEditor"
        @add-action="addAction"
        @opponent-score="addOpponentScore"
      />
      <ActivityPanel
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
        @edit-action="handleEditAction"
        @remove-opponent-score="removeOpponentScore"
        @undo="undoLastAction"
      />
      <LiveMatchPage
        v-if="matchLink && sharedInitialGame"
        :key="matchLink.matchId"
        :match-id="matchLink.matchId"
        :initial-game="sharedInitialGame"
        embedded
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
      @cancel="cancelPendingAction"
      @go-to-step="goToFlowStep"
      @select-player="selectPlayer"
      @select-assist="selectAssist"
      @select-rebound="selectRebound"
      @update:shot-location="pendingShotLocation = $event"
      @select-foul-type="chooseFoulType"
      @select-turnover-type="chooseTurnoverType"
      @finish="commitPendingAction"
    />
    <LineupDialog
      v-if="lineupEditorOpen"
      :team-name="displayTeamName(selectedTeam)"
      :players="teamPlayers"
      :selected-player-ids="draftCourtPlayerIds"
      :period-label="startingPeriod ? nextPeriodLabel : undefined"
      :error="lineupError"
      :player-fouls="playerFouls"
      @cancel="cancelLineupEdit"
      @save="saveLineup"
      @toggle="toggleDraftCourtPlayer"
    />
    </template>

    <footer class="app-footer flex items-center justify-between gap-3 pt-[22px] pb-[30px] text-[9px] text-[#aaa89f] max-xs:items-end">
      <div class="footer-copy flex items-center gap-2 max-xs:flex-wrap max-xs:gap-[5px]"><span class="footer-ball text-[11px] text-orange">◉</span> {{ t('app.footer') }} <span>·</span> Watchtower</div>
      <button
        v-if="game.gameStarted && !teamSetupOpen && !userProfileOpen && !rosterEditing && !statisticsOpen"
        class="new-match-button"
        type="button"
        :disabled="!rosterEditProfile"
        :title="t('scoreboard.editPlayersHint')"
        @click="openRosterEditor"
      >{{ t('scoreboard.editPlayers') }}</button>
      <button
        v-if="matchLink && !matchLink.finished && !teamSetupOpen && !userProfileOpen && !rosterEditing && !statisticsOpen"
        class="new-match-button"
        type="button"
        :disabled="matchSyncStatus !== 'synced'"
        @click="stopCurrentScoring"
      >{{ t('roles.stopScoring') }}</button>
      <span class="connection-indicator ml-auto flex items-center gap-2"><span class="connection-label whitespace-nowrap text-[11px] text-[#aaa89f]">{{ connectionLabel }}</span><span class="connection-status size-[0.9em] shrink-0 rounded-full bg-[#aaa89f]" :class="connection === 'online' ? 'is-online !bg-[#3a9d4a]' : connection === 'offline' ? 'is-offline !bg-[#c65a51]' : ''" role="status" :aria-label="connectionLabel"></span></span>
    </footer>

    <nav v-if="navigationVisible" class="app-tab-bar" :aria-label="t('app.primaryNavigation')">
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeNavigationTab === 'upcoming' }"
        type="button"
        :aria-current="activeNavigationTab === 'upcoming' ? 'page' : undefined"
        @click="openSchedule('upcoming')"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle class="basketball-tab-fill" cx="12" cy="12" r="8.5" stroke="none" />
            <circle cx="12" cy="12" r="8.5" />
            <path d="M3.5 12h17M6 6a9.4 9.4 0 0 1 0 12M18 6a9.4 9.4 0 0 0 0 12" />
          </svg>
        </span>
        <span>{{ t('app.upcomingGamesTab') }}</span>
      </button>
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeNavigationTab === 'history' }"
        type="button"
        :aria-current="activeNavigationTab === 'history' ? 'page' : undefined"
        @click="openSchedule('history')"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4.9 5.9A9 9 0 1 1 3 12M3 5v4h4M12 7v5l3.2 2" /></svg>
        </span>
        <span>{{ t('app.historyTab') }}</span>
      </button>
      <button
        class="app-tab-bar-item"
        :class="{ 'is-active': activeNavigationTab === 'statistics' }"
        type="button"
        :aria-current="activeNavigationTab === 'statistics' ? 'page' : undefined"
        @click="openStatistics"
      >
        <span class="app-tab-bar-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4 20V11h4v9M10 20V4h4v16M16 20V8h4v12" /></svg>
        </span>
        <span>{{ t('app.statisticsTab') }}</span>
      </button>
    </nav>

    <ThankYouOverlay v-if="thankYou" :teams="thankYou.teams" @done="closeThankYou" />
  </main>
</template>
