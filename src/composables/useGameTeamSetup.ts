import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { type GameMatchInfo, type GameState, type Player } from '../domain/game'
import { isYouthTeam } from '../domain/gameClock'
import { localDateKey } from '../domain/schedule'
import type { AppLocale } from '../i18n/types'
import { compactDurableStorage, initializeDurableStorage, requestPersistentStorage } from '../services/durableStorage'
import { loadDurableGameState } from '../services/gameStorage'
import { applyGameRoster, createGameRosterDraft } from '../services/gameRoster'
import { saveDurableMatchLink, type MatchLink } from '../services/matchEventLog'
import { reportError, reportWarning } from '../services/logger'
import {
  clearTeamSetupDraft,
  createDefaultTeamProfiles,
  hasSavedTeamProfiles,
  loadTeamProfileSelection,
  loadTeamProfiles,
  saveTeamProfileSelection,
  saveTeamProfiles,
  type TeamProfile,
} from '../services/teamProfiles'
import { loadCachedZoebasTeams, loadZoebasTeams, saveCachedZoebasTeams, type ZoebasTeam } from '../services/zoebasTeams'
import type { ZoebasMatch } from '../services/zoebasMatches'
import { isZoebasName, withStartingColors } from './teamColors'

interface GameTeamSetupOptions {
  game: GameState
  selectedTeamId: Ref<string>
  storageErrorKey: Ref<string>
  matchLink: Ref<MatchLink | null>
  beginPeriod: () => void
  initializeClock: () => void
  updateClock: () => void
  currentLocale: Readonly<ComputedRef<AppLocale>>
  translate: (key: string) => string
  recordLineupChanges: (selectedIds: string[], createdAt: number) => void
  loadSharedMatchState: () => Promise<void>
  completeInitialization: () => void
  setLocalMatchSync: () => void
  matchSyncConfigured: () => boolean
  scheduleMatchSync: () => void
}

function cloneProfiles(profiles: TeamProfile[]) {
  return profiles.map((profile) => ({ ...profile, players: profile.players.map((player) => ({ ...player })) }))
}

export function useGameTeamSetup({
  game,
  selectedTeamId,
  storageErrorKey,
  matchLink,
  beginPeriod,
  initializeClock,
  updateClock,
  currentLocale,
  translate: t,
  recordLineupChanges,
  loadSharedMatchState,
  completeInitialization,
  setLocalMatchSync,
  matchSyncConfigured,
  scheduleMatchSync,
}: GameTeamSetupOptions) {
  const teamProfiles = ref(createDefaultTeamProfiles())
  const selectedTeamProfileIds = ref<[string, string]>(['zoebas-x12-1', 'opponent-default'])
  const teamSetupOpen = ref(false)
  const teamSetupInitializing = ref(true)
  const teamSetupComplete = ref(false)
  const teamCatalog = ref<ZoebasTeam[]>([])
  const teamCatalogLoading = ref(true)
  const teamCatalogError = ref('')
  const teamCatalogCached = ref(false)
  let clockTimer: number | undefined

  const canCancelTeamSetup = computed(() => game.period !== undefined || game.gameStarted || game.actions.length > 0)
  const rosterEditProfile = computed(() => {
    const home = game.teams[0]
    const homePlayers = game.players.filter((player) => player.teamId === home.id)
    const matchesGame = (profile: TeamProfile) =>
      profile.id !== selectedTeamProfileIds.value[1] &&
      profile.name.trim().toLocaleLowerCase() === home.name.trim().toLocaleLowerCase() &&
      (homePlayers.length === 0 ||
        profile.players.some((player) =>
          homePlayers.some((item) => item.id === player.id || item.id === `${home.id}-${player.id}`),
        ))
    const selected = teamProfiles.value.find((item) => item.id === selectedTeamProfileIds.value[0])
    const profile =
      selected && matchesGame(selected)
        ? selected
        : (teamProfiles.value.find(matchesGame) ?? {
            id: crypto.randomUUID(),
            name: home.name,
            players: [],
          })
    return createGameRosterDraft(game, profile)
  })

  async function applyTeamSetup(
    profiles: TeamProfile[],
    profileIds: [string, string],
    selectedMatch: ZoebasMatch | null = null,
    manualOpponentName = '',
    manualStart = '',
    practice = false,
    opponentClub = '',
  ) {
    const homeProfile = profiles.find((profile) => profile.id === profileIds[0])
    const awayProfile = profiles.find((profile) => profile.id === profileIds[1])
    if (!homeProfile?.catalogTeamId || !awayProfile || profileIds[0] === profileIds[1]) {
      storageErrorKey.value = 'errors.invalidTeamSetup'
      return false
    }

    const matchHomeName = selectedMatch?.homeTeamName.toLocaleLowerCase() ?? ''
    const selectedTeamName = homeProfile.name.toLocaleLowerCase()
    const matchOwnTeamIsHome =
      !selectedMatch || matchHomeName.includes(selectedTeamName) || selectedTeamName.includes(matchHomeName)
    const opponentName = selectedMatch
      ? matchOwnTeamIsHome
        ? selectedMatch.awayTeamName
        : selectedMatch.homeTeamName
      : manualOpponentName.trim() || awayProfile.name.trim()
    const teams = withStartingColors(
      { id: 'home', name: homeProfile.name.trim(), zoebas: true },
      {
        id: 'away',
        name: opponentName,
        ...(opponentClub.trim() ? { club: opponentClub.trim() } : {}),
        zoebas: isZoebasName(opponentName) || isZoebasName(opponentClub),
      },
    )
    const players = [homeProfile, awayProfile].flatMap<Player>((profile, index) => [
      ...profile.players
        .filter((player) => player.isParticipating)
        .map((player, playerIndex) => ({
          id: `${teams[index].id}-${player.id}`,
          name: player.name.trim(),
          teamId: teams[index].id,
          jerseyNumber: player.jerseyNumber,
          ...(player.statisticsPrivate ? { statisticsPrivate: true } : {}),
          isOnCourt: index === 1 && playerIndex < 5,
        })),
    ])
    const now = new Date()
    const matchInfo: GameMatchInfo | undefined = practice
      ? {
          id: `practice-${crypto.randomUUID()}`,
          date: localDateKey(now),
          startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          venue: '',
          startsAt: now.toISOString(),
          kind: 'practice',
        }
      : selectedMatch
        ? {
            id: selectedMatch.id,
            date: selectedMatch.date,
            startTime: selectedMatch.startTime,
            venue: selectedMatch.venue,
            startsAt: new Date(`${selectedMatch.date}T${selectedMatch.startTime}:00`).toISOString(),
          }
        : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(manualStart) && Number.isFinite(new Date(manualStart).getTime())
          ? {
              id: `manual-${crypto.randomUUID()}`,
              date: manualStart.slice(0, 10),
              startTime: manualStart.slice(11, 16),
              venue: '',
              startsAt: new Date(manualStart).toISOString(),
            }
          : undefined
    const nextGame: GameState = {
      teams,
      players,
      actions: [],
      timeline: [],
      gameStarted: false,
      localMatchId: crypto.randomUUID(),
      period: 0,
      ...(!homeProfile.catalogTeamId.startsWith('local-') ? { catalogTeamId: homeProfile.catalogTeamId } : {}),
      youth: isYouthTeam(homeProfile.catalogTeamId) || isYouthTeam(homeProfile.name),
      ...(matchInfo ? { matchInfo } : {}),
    }
    const isValidRoster = (teamId: string) => {
      const teamPlayers = players.filter((player) => player.teamId === teamId)
      return (
        teamPlayers.length >= 2 &&
        teamPlayers.every((player) => player.name && /^\d{1,2}$/.test(player.jerseyNumber)) &&
        new Set(teamPlayers.map((player) => Number(player.jerseyNumber))).size === teamPlayers.length
      )
    }
    if (
      !isValidRoster('home') ||
      (practice && (homeProfile.catalogTeamId.startsWith('local-') || !isValidRoster('away'))) ||
      !opponentName
    ) {
      storageErrorKey.value = 'errors.invalidTeamSetup'
      return false
    }

    try {
      saveTeamProfiles(profiles)
      saveTeamProfileSelection(profileIds)
      await saveDurableMatchLink(null)
      clearTeamSetupDraft()
      if (
        storageErrorKey.value === 'errors.loadTeams' ||
        storageErrorKey.value === 'errors.saveTeams' ||
        storageErrorKey.value === 'errors.invalidTeamSetup'
      ) {
        storageErrorKey.value = ''
      }
    } catch (error) {
      reportError('Failed to save team setup.', error)
      storageErrorKey.value = 'errors.saveTeams'
      return false
    }

    teamProfiles.value = cloneProfiles(profiles)
    selectedTeamProfileIds.value = [...profileIds]
    teamSetupComplete.value = true
    teamSetupOpen.value = false
    matchLink.value = null
    setLocalMatchSync()
    Object.assign(game, nextGame, {
      matchInfo,
      catalogTeamId: nextGame.catalogTeamId,
      clock: undefined,
      localFinishedAt: undefined,
    })
    selectedTeamId.value = 'home'
    void requestPersistentStorage()
      .then((persisted) => {
        if (persisted === false) console.info('Persistent local storage was not granted by the browser.')
      })
      .catch((error) => {
        reportWarning('Could not request persistent local storage.', error)
      })
    beginPeriod()
    if (matchSyncConfigured()) scheduleMatchSync()
    return true
  }

  function updateSelectedProfilesFromGame() {
    const profiles = cloneProfiles(teamProfiles.value)
    for (const [index, teamId] of ['home', 'away'].entries()) {
      const profile = profiles.find((item) => item.id === selectedTeamProfileIds.value[index])
      const team = game.teams.find((item) => item.id === teamId)
      if (!profile || !team) continue
      profile.name = team.name.trim()
      for (const player of profile.players) {
        player.isParticipating = false
        player.isOnCourt = false
      }
      for (const player of game.players.filter((item) => item.teamId === teamId)) {
        const profilePlayer =
          profile.players.find((item) => item.id === player.id) ??
          profile.players.find((item) => `${teamId}-${item.id}` === player.id)
        const profilePlayerId = profilePlayer?.id ?? player.id
        const updatedPlayer: TeamProfile['players'][number] = {
          id: profilePlayerId,
          name: player.name.trim(),
          jerseyNumber: player.jerseyNumber,
          ...(profilePlayer?.catalogName ? { catalogName: profilePlayer.catalogName } : {}),
          ...(profilePlayer?.statisticsPrivate || player.statisticsPrivate ? { statisticsPrivate: true } : {}),
          isParticipating: player.isParticipating !== false,
          isOnCourt: player.isOnCourt,
        }
        if (profilePlayer) Object.assign(profilePlayer, updatedPlayer)
        else profile.players.push(updatedPlayer)
      }
    }
    try {
      saveTeamProfiles(profiles)
      teamProfiles.value = profiles
      if (storageErrorKey.value === 'errors.loadTeams' || storageErrorKey.value === 'errors.saveTeams') {
        storageErrorKey.value = ''
      }
      return true
    } catch (error) {
      reportError('Failed to save team profiles.', error)
      storageErrorKey.value = 'errors.saveTeams'
      return false
    }
  }

  function saveGameRoster(profile: TeamProfile) {
    if (storageErrorKey.value === 'errors.storageFull') return false
    const nextPlayers = applyGameRoster(game, profile)
    const homeId = game.teams[0].id
    const onCourt = nextPlayers.filter((player) => player.teamId === homeId && player.isOnCourt)
    if ((game.period ?? 0) > 0 && onCourt.length < 2) {
      storageErrorKey.value = 'errors.minOnCourt'
      return false
    }
    const profiles = teamProfiles.value.some((item) => item.id === profile.id)
      ? teamProfiles.value.map((item) => (item.id === profile.id ? profile : item))
      : [...teamProfiles.value, profile]
    const profileIds: [string, string] = [profile.id, selectedTeamProfileIds.value[1]]
    try {
      saveTeamProfiles(profiles)
      if (profile.id !== selectedTeamProfileIds.value[0]) saveTeamProfileSelection(profileIds)
    } catch (error) {
      reportError('Failed to save team roster.', error)
      storageErrorKey.value = 'errors.saveTeams'
      return false
    }
    selectedTeamId.value = homeId
    if ((game.period ?? 0) > 0)
      recordLineupChanges(
        onCourt.map((player) => player.id),
        Date.now(),
      )
    game.players = nextPlayers
    teamProfiles.value = profiles
    selectedTeamProfileIds.value = profileIds
    storageErrorKey.value = ''
    return true
  }

  function openTeamSetup() {
    teamSetupOpen.value = true
  }

  function cancelTeamSetup(force = false) {
    if (force || canCancelTeamSetup.value) teamSetupOpen.value = false
  }

  async function mountLifecycle() {
    let hasSavedSelection = false
    let loadedGame: GameState | null = null
    try {
      await initializeDurableStorage()
      await compactDurableStorage()
      const savedState = await loadDurableGameState(currentLocale.value)
      if (savedState) {
        loadedGame = savedState
        Object.assign(game, savedState)
        selectedTeamId.value = game.teams[0].id
      }
    } catch (error) {
      reportError('Failed to load saved game state.', error)
      storageErrorKey.value = 'errors.loadGame'
    }

    try {
      teamProfiles.value = loadTeamProfiles()
      const savedSelection = loadTeamProfileSelection()
      const validSelection = savedSelection?.every((id) => teamProfiles.value.some((profile) => profile.id === id))
      const needsLegacyMigration =
        !hasSavedTeamProfiles() && loadedGame !== null && (loadedGame.gameStarted || loadedGame.actions.length > 0)
      if (needsLegacyMigration && loadedGame) {
        teamProfiles.value = loadedGame.teams.map((team) => ({
          id: `migrated-${team.id}`,
          name: team.name,
          players: loadedGame.players
            .filter((player) => player.teamId === team.id)
            .map((player) => ({
              id: player.id,
              name: player.name,
              jerseyNumber: player.jerseyNumber,
              ...(player.statisticsPrivate ? { statisticsPrivate: true } : {}),
              isParticipating: true,
              isOnCourt: player.isOnCourt,
            })),
        }))
        selectedTeamProfileIds.value = [teamProfiles.value[0].id, teamProfiles.value[1].id]
        try {
          saveTeamProfiles(teamProfiles.value)
          saveTeamProfileSelection(selectedTeamProfileIds.value)
        } catch (error) {
          reportError('Failed to migrate the active game to team profiles.', error)
          storageErrorKey.value = 'errors.saveTeams'
        }
        teamSetupComplete.value = true
        teamSetupOpen.value = false
      } else if (savedSelection && validSelection) {
        selectedTeamProfileIds.value = savedSelection
        hasSavedSelection = true
      } else {
        selectedTeamProfileIds.value = [teamProfiles.value[0].id, teamProfiles.value[1]?.id ?? teamProfiles.value[0].id]
      }
      if (!needsLegacyMigration) {
        teamSetupComplete.value = hasSavedTeamProfiles() && hasSavedSelection
        const hasExistingGame =
          !!loadedGame && (loadedGame.period !== undefined || loadedGame.gameStarted || loadedGame.actions.length > 0)
        teamSetupOpen.value = !hasExistingGame
      }
    } catch (error) {
      reportError('Failed to load team profiles.', error)
      storageErrorKey.value = 'errors.loadTeams'
      teamProfiles.value = createDefaultTeamProfiles()
      teamSetupComplete.value = false
      teamSetupOpen.value = true
    }
    if (loadedGame) initializeClock()

    await loadSharedMatchState()
    completeInitialization()
    teamSetupInitializing.value = false
    clockTimer = window.setInterval(updateClock, 250)

    try {
      if (!navigator.onLine) {
        const cached = loadCachedZoebasTeams()
        if (!cached) throw new Error('No cached team catalog is available.')
        teamCatalog.value = cached
        teamCatalogCached.value = true
      } else {
        teamCatalog.value = await loadZoebasTeams()
        try {
          saveCachedZoebasTeams(teamCatalog.value)
        } catch (error) {
          reportError('Failed to cache the team catalog.', error)
          storageErrorKey.value = 'errors.saveTeams'
        }
      }
    } catch (error) {
      reportError('Failed to load the Zoebas team catalog.', error)
      try {
        const cached = loadCachedZoebasTeams()
        if (cached) {
          teamCatalog.value = cached
          teamCatalogCached.value = true
        } else teamCatalogError.value = t('errors.loadTeamCatalog')
      } catch (cacheError) {
        reportError('Failed to load the cached team catalog.', cacheError)
        teamCatalogError.value = t('errors.loadTeamCatalog')
      }
    } finally {
      teamCatalogLoading.value = false
    }
  }

  function unmountLifecycle() {
    if (clockTimer !== undefined) window.clearInterval(clockTimer)
  }

  return {
    teamProfiles,
    selectedTeamProfileIds,
    teamSetupOpen,
    teamSetupInitializing,
    teamSetupComplete,
    canCancelTeamSetup,
    teamCatalog,
    teamCatalogLoading,
    teamCatalogError,
    teamCatalogCached,
    rosterEditProfile,
    applyTeamSetup,
    updateSelectedProfilesFromGame,
    saveGameRoster,
    openTeamSetup,
    cancelTeamSetup,
    mountLifecycle,
    unmountLifecycle,
  }
}
