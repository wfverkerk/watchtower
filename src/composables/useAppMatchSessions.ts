import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { errorMessage } from '../domain/guards'
import { parseGameState, type GameState, type Player } from '../domain/game'
import type { ScheduleGame } from '../domain/schedule'
import { reportError } from '../services/logger'
import type { MatchLink } from '../services/matchEventLog'
import { loadSharedGame } from '../services/sharedMatch'
import type { UserProfile } from '../services/userProfile'

type Side = 'home' | 'away'

interface AppMatchSessionOptions {
  game: GameState
  matchLink: Readonly<Ref<MatchLink | null>>
  teamPlayers: Readonly<Ref<Player[]>>
  userProfile: Readonly<Ref<UserProfile | null>>
  hasCurrentGame: Readonly<Ref<boolean>>
  pageError: Ref<string>
  matchSyncError: Readonly<Ref<string>>
  homeOpen: Ref<boolean>
  joinSharedMatch: (id: string, displayName: string, side: Side) => Promise<boolean>
  openRosterEditor: () => void
  load?: typeof loadSharedGame
  parse?: typeof parseGameState
}

export function useAppMatchSessions({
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
  load = loadSharedGame,
  parse = parseGameState,
}: AppMatchSessionOptions) {
  const sharedInitialGame = ref<GameState | null>(null)
  const sharedInitialError = ref('')
  const onlineRefresh = ref(0)

  watch(
    [() => matchLink.value?.matchId, onlineRefresh],
    async ([id], old, onCleanup) => {
      let cancelled = false
      onCleanup(() => {
        cancelled = true
      })
      if (id !== old?.[0]) sharedInitialGame.value = null
      if (!id) {
        sharedInitialGame.value = null
        sharedInitialError.value = ''
        return
      }
      try {
        const data = await load(id)
        if (!cancelled) {
          sharedInitialGame.value = parse(data)
          sharedInitialError.value = ''
        }
      } catch (error) {
        if (!cancelled) {
          reportError('Failed to load the live match.', error)
          sharedInitialError.value = errorMessage(error)
        }
      }
    },
    { immediate: true },
  )

  function refreshOnlineData() {
    onlineRefresh.value += 1
  }

  onMounted(() => window.addEventListener('online', refreshOnlineData))
  onUnmounted(() => window.removeEventListener('online', refreshOnlineData))

  async function joinSession(id: string, side: Side = 'home', scheduledGame?: ScheduleGame) {
    const profile = userProfile.value
    if (!profile) return
    pageError.value = ''
    try {
      if (hasCurrentGame.value) return
      if (!(await joinSharedMatch(id, profile.name, side))) {
        pageError.value = matchSyncError.value
        return
      }

      if (scheduledGame?.kind === 'result' || scheduledGame?.kind === 'program') {
        for (const [index, team] of game.teams.entries()) {
          const scheduleSide = index === 0 ? side : side === 'home' ? 'away' : 'home'
          const club = scheduleSide === 'home' ? scheduledGame.homeClub : scheduledGame.awayClub
          if (club) team.club = club
        }
      }
      homeOpen.value = false
      if (!game.gameStarted && !teamPlayers.value.length) openRosterEditor()
    } catch (error) {
      reportError('Failed to join session.', error)
      pageError.value = errorMessage(error)
    }
  }

  return { sharedInitialGame, sharedInitialError, joinSession, refreshOnlineData }
}
