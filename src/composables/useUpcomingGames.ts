import { reportError } from '../services/logger'
import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue'
import { errorMessage } from '../domain/guards'
import {
  gameStartMs,
  groupByDay,
  groupTeams,
  isTestScheduleGame,
  localDateKey,
  scheduleBucket,
  type ScheduleGame,
} from '../domain/schedule'
import { useFavoriteTeams } from './useFavoriteTeams'
import { useOpponentTeams } from './useOpponentTeams'
import { listMatchSessions, type MatchSession } from '../services/sharedMatch'
import { loadSchedule } from '../services/zoebasSchedule'
import { activeTimeTravelDays, devNow } from '../services/devClock'
import { activeServerScenario, loadServerScenario } from '../services/serverScenario'

export function useUpcomingGames(options: {
  configured: Ref<boolean>
  hasCurrentGame: Ref<boolean>
  currentMatchId: Ref<string | null>
  testMode: Ref<boolean>
  initialMode?: 'mine' | 'all'
}) {
  const allSessions = ref<MatchSession[]>([])
  const schedule = ref<ScheduleGame[]>([])
  const scheduleError = ref('')
  const error = ref('')
  const loading = ref(false)
  const now = ref(devNow())
  const { favorites, setFavorites } = useFavoriteTeams()
  const { refreshOpponentTeams } = useOpponentTeams()
  const mode = ref<'mine' | 'all'>(options.initialMode ?? (favorites.value.length ? 'mine' : 'all'))
  const editing = ref(false)
  const draftFavorites = ref<string[]>([])
  let timer: number | undefined
  const lastRefresh = ref(0)
  const simulatedServer = activeServerScenario() !== null
  const localCompletedReport = simulatedServer ? null : loadServerScenario('completed-report')

  const testTeamNames = computed(
    () => new Set(schedule.value.filter(isTestScheduleGame).flatMap((game) => [game.homeTeam, game.awayTeam])),
  )
  const zoebasTeamNames = computed(
    () =>
      new Set(
        schedule.value
          .flatMap((game) => [
            game.homeClub === 'Zoebas' ? game.homeTeam : null,
            game.awayClub === 'Zoebas' ? game.awayTeam : null,
          ])
          .filter((name): name is string => name !== null),
      ),
  )
  const teamNames = computed(() =>
    [...new Set(schedule.value.flatMap((game) => [game.homeTeam, game.awayTeam]))]
      .filter((name) => zoebasTeamNames.value.has(name) && !testTeamNames.value.has(name))
      .sort((left, right) => left.localeCompare(right)),
  )
  const teamSections = computed(() => groupTeams(teamNames.value, testTeamNames.value))
  const favoriteSections = computed(() =>
    teamSections.value.map((section) => ({
      group: section.group,
      teams: section.teams.map((name) => ({ key: name, label: name })),
    })),
  )
  const realFavoriteTeams = computed(() => favorites.value.filter((name) => !testTeamNames.value.has(name)))
  const showMine = computed(
    () => !options.testMode.value && mode.value === 'mine' && realFavoriteTeams.value.length > 0,
  )
  const visibleSchedule = computed(() => {
    const scoped = simulatedServer
      ? schedule.value
      : [
          ...schedule.value,
          ...(options.testMode.value && localCompletedReport ? localCompletedReport.schedule : []),
        ].filter((game) => isTestScheduleGame(game) === options.testMode.value)
    return showMine.value
      ? scoped.filter(
          (game) => realFavoriteTeams.value.includes(game.homeTeam) || realFavoriteTeams.value.includes(game.awayTeam),
        )
      : scoped
  })
  const selectableTeamNames = computed(() => teamNames.value)
  const allDraftSelected = computed(
    () =>
      selectableTeamNames.value.length > 0 &&
      selectableTeamNames.value.every((name) => draftFavorites.value.includes(name)),
  )
  const openGames = computed(() =>
    visibleSchedule.value.filter((game) => {
      const session = sessionForGame(game)
      if (activeTimeTravelDays()) return hasOpenSession(game) || scheduleBucket(game, now.value) === 'open'
      return session ? hasOpenSession(game) : scheduleBucket(game, now.value) === 'open'
    }),
  )
  const upcomingDays = computed(() =>
    groupByDay(
      visibleSchedule.value.filter((game) => !sessionForGame(game) && scheduleBucket(game, now.value) === 'upcoming'),
    ),
  )
  const historyGames = computed(() =>
    visibleSchedule.value
      .filter((game) => !hasOpenSession(game) && scheduleBucket(game, now.value) === 'history')
      .sort((left, right) => gameStartMs(right) - gameStartMs(left)),
  )
  const historyDays = computed(() => groupByDay(historyGames.value))

  function sessionForGame(game: ScheduleGame) {
    return (
      localCompletedReport?.sessions.find((session) => session.scheduleId === game.id) ??
      allSessions.value.find((session) => session.scheduleId === game.id)
    )
  }

  function hasOpenSession(game: ScheduleGame) {
    const status = sessionForGame(game)?.status
    return status === 'open' || status === 'live'
  }

  function isCurrentGame(game: ScheduleGame) {
    return !!options.currentMatchId.value && sessionForGame(game)?.id === options.currentMatchId.value
  }

  function canPick(game: ScheduleGame) {
    if (isCurrentGame(game)) return true
    if (activeTimeTravelDays()) return true
    if (options.hasCurrentGame.value) return false
    const session = sessionForGame(game)
    if (session) return session.status === 'open' || session.status === 'live'
    return scheduleBucket(game, now.value) === 'open' || isLiveGame(game)
  }

  function isLiveGame(game: ScheduleGame) {
    return sessionForGame(game)?.status === 'live' || game.status.trim().toLowerCase() === 'live'
  }

  function isReadyGame(game: ScheduleGame) {
    if (!canPick(game) || isLiveGame(game)) return false
    return !sessionForGame(game) && now.value < gameStartMs(game)
  }

  function selectAll() {
    mode.value = 'all'
    editing.value = false
  }

  function startEditing() {
    draftFavorites.value = [...realFavoriteTeams.value]
    editing.value = true
  }

  function cancelEditing() {
    draftFavorites.value = []
    editing.value = false
  }

  function selectMine() {
    mode.value = 'mine'
    if (!favorites.value.length) startEditing()
    else editing.value = false
  }

  function toggleDraft(teamName: string) {
    draftFavorites.value = draftFavorites.value.includes(teamName)
      ? draftFavorites.value.filter((name) => name !== teamName)
      : [...draftFavorites.value, teamName]
  }

  function pickAllTeams() {
    draftFavorites.value = [...selectableTeamNames.value]
  }

  function clearTeams() {
    draftFavorites.value = []
  }

  function saveMyTeams() {
    setFavorites(draftFavorites.value)
    mode.value = favorites.value.length ? 'mine' : 'all'
    editing.value = false
    void refresh()
  }

  async function refreshSchedule() {
    try {
      schedule.value = await loadSchedule()
      scheduleError.value = ''
    } catch (reason) {
      reportError('Failed to load the schedule.', reason)
      scheduleError.value = errorMessage(reason)
    }
    void refreshOpponentTeams()
  }

  async function refresh() {
    if (loading.value || !options.configured.value) return
    now.value = devNow()
    lastRefresh.value = now.value
    loading.value = true
    try {
      allSessions.value = await listMatchSessions(true)
      error.value = ''
      await refreshSchedule()
    } catch (reason) {
      reportError('Failed to load match sessions.', reason)
      error.value = errorMessage(reason)
    } finally {
      loading.value = false
    }
  }

  function isExpandedDay(date: string, index: number) {
    return date === localDateKey(new Date(now.value)) || index === 0
  }

  function refreshClock() {
    now.value = devNow()
  }

  onMounted(() => {
    void refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refreshClock)
    document.addEventListener('visibilitychange', refreshClock)
    timer = window.setInterval(() => {
      refreshClock()
      if (now.value - lastRefresh.value >= 30_000) void refresh()
    }, 10_000)
  })
  onUnmounted(() => {
    window.removeEventListener('online', refresh)
    window.removeEventListener('focus', refreshClock)
    document.removeEventListener('visibilitychange', refreshClock)
    if (timer !== undefined) window.clearInterval(timer)
  })

  return {
    error,
    scheduleError,
    loading,
    now,
    lastRefresh,
    schedule,
    allSessions,
    mode,
    editing,
    draftFavorites,
    favoriteSections,
    showMine,
    openGames,
    upcomingDays,
    historyGames,
    historyDays,
    allDraftSelected,
    sessionForGame,
    isCurrentGame,
    canPick,
    isLiveGame,
    isReadyGame,
    isExpandedDay,
    refresh,
    selectAll,
    selectMine,
    startEditing,
    cancelEditing,
    toggleDraft,
    pickAllTeams,
    clearTeams,
    saveMyTeams,
  }
}
