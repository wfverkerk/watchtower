import { reportError } from '../services/logger'
import { computed, onMounted, onUnmounted, reactive, ref, watch, type Ref } from 'vue'
import {
  canStartGame as isReadyToStart,
  createInitialGameState,
  getPlayerName,
  getPeriodTeamFouls,
  getRecentActions,
  getScore,
  getTeamStats,
  parseGameState,
  type GameState,
} from '../domain/game'
import { pauseClock } from '../domain/gameClock'
import { saveDurableGameState } from '../services/gameStorage'
import { saveDurableLocalMatch } from '../services/localMatches'
import { type MatchLink } from '../services/matchEventLog'
import { isAppLocale, useLocale } from '../i18n/useLocale'
import { DurableStorageQuotaError } from '../services/durableStorage'
import { useGameActionFlow } from './useGameActionFlow'
import { useGameLineupClock } from './useGameLineupClock'
import { useGameMatchSync } from './useGameMatchSync'
import { useGameTeamSetup } from './useGameTeamSetup'

export function useGameSession(expertMode: Readonly<Ref<boolean>> = ref(false)) {
  const { t, locale, displayPlayerName } = useLocale()
  const currentLocale = computed(() => (isAppLocale(locale.value) ? locale.value : 'nl'))
  const game = reactive<GameState>(createInitialGameState(currentLocale.value))
  const selectedTeamId = ref(game.teams[0].id)
  const storageErrorKey = ref('')
  const matchLink = ref<MatchLink | null>(null)

  const selectedTeam = computed(() => game.teams.find((team) => team.id === selectedTeamId.value) ?? game.teams[0])
  const allTeamPeople = computed(() => game.players.filter((player) => player.teamId === selectedTeamId.value))
  const teamPeople = computed(() => allTeamPeople.value.filter((player) => player.isParticipating !== false))
  const teamPlayers = computed(() => teamPeople.value)
  const onCourtPlayers = computed(() => teamPlayers.value.filter((player) => player.isOnCourt))
  const canStartNewMatch = computed(() => !game.gameStarted && (!!game.localFinishedAt || !!matchLink.value?.finished))
  const scores = computed(() => getScore(game))
  const teamStats = computed(() => getTeamStats(game))
  const periodTeamFouls = computed(() => getPeriodTeamFouls(game))
  const recentActions = computed(() => getRecentActions(game, game.actions.length, t('app.unknownPlayer')))
  const lineupError = computed(() => (lineupErrorKey.value ? t(lineupErrorKey.value) : ''))
  const storageError = computed(() => (storageErrorKey.value ? t(storageErrorKey.value) : ''))
  const actionFlow = useGameActionFlow({
    game,
    expertMode,
    selectedTeamId,
    storageErrorKey,
    matchLink,
    allTeamPeople,
    teamPeople,
    onCourtPlayers,
    coachLabel: computed(() => t('controls.coach')),
  })
  const {
    scoreNotification,
    pickerPlayers,
    playerFouls,
    pendingAction,
    pendingFlow,
    pendingFlowIndex,
    pendingScorerId,
    pendingAssistId,
    pendingReboundId,
    pendingShotLocation,
    pendingFoulType,
    pendingTurnoverType,
    editingActionId,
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
  } = actionFlow
  const teamSetupDependencies: {
    lineupClock?: ReturnType<typeof useGameLineupClock>
    matchSync?: ReturnType<typeof useGameMatchSync>
  } = {}
  const teamSetup = useGameTeamSetup({
    game,
    selectedTeamId,
    storageErrorKey,
    matchLink,
    beginPeriod: () => teamSetupDependencies.lineupClock!.beginPeriod(),
    initializeClock: () => teamSetupDependencies.lineupClock!.initializeClock(),
    updateClock: () => teamSetupDependencies.lineupClock!.updateClock(),
    recordLineupChanges: (selectedIds, createdAt) =>
      teamSetupDependencies.lineupClock!.recordLineupChanges(selectedIds, createdAt),
    currentLocale,
    translate: t,
    loadSharedMatchState: () => teamSetupDependencies.matchSync!.loadSharedMatchState(),
    completeInitialization: () => teamSetupDependencies.matchSync!.completeInitialization(),
    setLocalMatchSync: () => {
      teamSetupDependencies.matchSync!.matchSyncStatus.value = 'local'
      teamSetupDependencies.matchSync!.matchSyncError.value = ''
    },
    matchSyncConfigured: () => teamSetupDependencies.matchSync!.matchSyncConfigured,
    scheduleMatchSync: () => teamSetupDependencies.matchSync!.scheduleMatchSync(),
  })
  const {
    teamProfiles,
    rosterEditProfile,
    selectedTeamProfileIds,
    teamSetupOpen,
    teamSetupInitializing,
    teamSetupComplete,
    canCancelTeamSetup,
    teamCatalog,
    teamCatalogLoading,
    teamCatalogError,
    teamCatalogCached,
    applyTeamSetup,
    updateSelectedProfilesFromGame,
    saveGameRoster,
    openTeamSetup,
    cancelTeamSetup,
    mountLifecycle: mountTeamSetupLifecycle,
    unmountLifecycle: unmountTeamSetupLifecycle,
  } = teamSetup
  const lineupClock = useGameLineupClock({
    game,
    selectedTeamId,
    teamPlayers,
    onCourtPlayers,
    storageErrorKey,
    teamProfiles,
    selectedTeamProfileIds,
    pendingScorerId,
    cancelPendingAction,
  })
  const {
    lineupEditorOpen,
    startingPeriod,
    draftCourtPlayerIds,
    lineupErrorKey,
    openLineupEditor,
    openSubstitutionEditor,
    beginPeriod,
    toggleDraftCourtPlayer,
    saveLineup,
    cancelLineupEdit,
    initializeClock,
    pauseGameClock,
  } = lineupClock
  teamSetupDependencies.lineupClock = lineupClock
  const matchSync = useGameMatchSync({
    game,
    matchLink,
    selectedTeamId,
    teamSetupOpen,
    teamSetupComplete,
    storageErrorKey,
    currentLocale,
    translate: t,
    initializeClock,
    toggleGame,
  })
  const {
    matchSyncStatus,
    matchSyncError,
    matchSyncConfigured,
    markMatchFinished,
    stopScoring,
    joinSharedMatch,
    mountLifecycle: mountMatchSyncLifecycle,
    unmountLifecycle: unmountMatchSyncLifecycle,
  } = matchSync
  teamSetupDependencies.matchSync = matchSync
  const canStart = computed(
    () =>
      teamSetupComplete.value &&
      (game.period === 0
        ? game.players.filter((player) => player.teamId === game.teams[0].id && player.isParticipating !== false)
            .length >= 2
        : isReadyToStart(game)),
  )

  function playerName(playerId: string) {
    if (playerId.startsWith('coach-') && !game.players.some((player) => player.id === playerId)) {
      return t('controls.coach')
    }
    return displayPlayerName(getPlayerName(game, playerId, t('app.unknownPlayer')))
  }

  function toggleGame() {
    if (storageErrorKey.value === 'errors.storageFull') return
    if (matchLink.value?.finished) return
    if (!game.gameStarted) {
      if (!canStart.value) return
      if (game.period === 0) {
        beginPeriod()
        return
      }

      if (!updateSelectedProfilesFromGame()) return
      selectedTeamId.value = game.teams[0].id
    }
    if (game.gameStarted && game.clock) {
      pauseGameClock()
    }
    game.gameStarted = !game.gameStarted
  }

  async function finishLocalMatch() {
    if (matchLink.value || game.localFinishedAt) return false
    const finishedAt = new Date().toISOString()
    const id = game.localMatchId ?? crypto.randomUUID()
    const finishedGame = parseGameState(
      {
        ...game,
        localMatchId: id,
        localFinishedAt: finishedAt,
        gameStarted: false,
        ...(game.clock ? { clock: pauseClock(game.clock, Date.now()) } : {}),
      },
      currentLocale.value,
    )
    try {
      await saveDurableLocalMatch({ id, finishedAt, game: finishedGame })
      Object.assign(game, finishedGame)
      storageErrorKey.value = ''
      return true
    } catch (error) {
      reportError('Failed to archive the local match.', error)
      storageErrorKey.value = 'errors.saveGame'
      return false
    }
  }

  watch(
    game,
    (value) => {
      saveDurableGameState(value)
        .then(() => {
          if (storageErrorKey.value === 'errors.saveGame' || storageErrorKey.value === 'errors.loadGame') {
            storageErrorKey.value = ''
          }
        })
        .catch((error) => {
          reportError('Failed to save game state.', error)
          storageErrorKey.value = error instanceof DurableStorageQuotaError ? 'errors.storageFull' : 'errors.saveGame'
        })
    },
    { deep: true },
  )

  onMounted(mountTeamSetupLifecycle)
  onMounted(mountMatchSyncLifecycle)
  onUnmounted(() => {
    unmountMatchSyncLifecycle()
    unmountTeamSetupLifecycle()
  })

  return {
    game,
    selectedTeamId,
    selectedTeam,
    teamPlayers,
    onCourtPlayers,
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
    editingActionId,
    lineupEditorOpen,
    startingPeriod,
    draftCourtPlayerIds,
    teamProfiles,
    rosterEditProfile,
    selectedTeamProfileIds,
    teamSetupOpen,
    teamSetupInitializing,
    teamSetupComplete,
    canCancelTeamSetup,
    teamCatalog,
    teamCatalogLoading,
    teamCatalogError,
    teamCatalogCached,
    lineupError,
    storageError,
    matchLink,
    matchSyncStatus,
    matchSyncError,
    matchSyncConfigured,
    playerName,
    addAction,
    addOpponentScore,
    removeOpponentScore,
    selectPlayer,
    pendingFoulType,
    pendingTurnoverType,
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
    stopScoring,
    joinSharedMatch,
  }
}
