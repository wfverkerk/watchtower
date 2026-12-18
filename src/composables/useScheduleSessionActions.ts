import { ref, type Ref } from 'vue'
import { createInitialGameState, type GameState } from '../domain/game'
import { errorMessage } from '../domain/guards'
import { gameStartMs, type ScheduleGame } from '../domain/schedule'
import { isZoebasName, withStartingColors } from './teamColors'
import {
  joinMatchSession,
  openScheduleSession,
  transferMatchScorer,
  type MatchSession,
} from '../services/sharedMatch'
import { loadMatchScorers } from '../services/statistics'
import { openVideoReplaySession } from '../services/videoReplay'
import { activeTimeTravelDays } from '../services/devClock'

type Translate = (key: string, params?: Record<string, string | number>) => string

type Options = {
  displayName: Ref<string>
  hasCurrentGame: Ref<boolean>
  error: Ref<string>
  t: Translate
  emit: {
    (event: 'resume'): void
    (event: 'join', id: string, side: 'home' | 'away', game?: ScheduleGame): void
    (event: 'view', id: string): void
  }
  sessionForGame: (game: ScheduleGame) => MatchSession | undefined
  isCurrentGame: (game: ScheduleGame) => boolean
  refresh: () => Promise<void>
}

export function useScheduleSessionActions(options: Options) {
  const roleGame = ref<{ game: ScheduleGame; sessionId: string | null } | null>(null)
  const roleBusy = ref(false)
  const checking = ref(false)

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
      matchInfo: {
        id: game.id,
        date: game.date,
        startTime: game.startTime,
        venue: game.venue,
        startsAt: new Date(gameStartMs(game)).toISOString(),
      },
    }
  }

  function claimMessage(reason: unknown) {
    const message = errorMessage(reason)
    if (message.includes('several scorers')) return options.t('roles.claimMultiple')
    if (message.includes('not possible')) return options.t('roles.claimFailed')
    return message
  }

  async function startScheduleSession(game: ScheduleGame, side: 'home' | 'away') {
    options.error.value = ''
    try {
      const joined = await openScheduleSession(game.id, scheduleGameState(game), options.displayName.value)
      await transferMatchScorer(joined.link.matchId)
      options.emit('join', joined.link.matchId, trackedSide(game) ?? side, game)
      await options.refresh()
    } catch (reason) {
      console.error('Failed to open the scheduled session.', reason)
      options.error.value = claimMessage(reason)
    }
  }

  async function startVideoReplay(game: ScheduleGame) {
    if (roleBusy.value || options.hasCurrentGame.value) return
    roleBusy.value = true
    options.error.value = ''
    try {
      const replay = await openVideoReplaySession(scheduleGameState(game), options.displayName.value)
      await transferMatchScorer(replay.matchId)
      options.emit('join', replay.matchId, trackedSide(game) ?? 'home', game)
    } catch (reason) {
      console.error('Failed to start video replay.', reason)
      options.error.value = errorMessage(reason)
    } finally {
      roleBusy.value = false
    }
  }

  async function tapGame(game: ScheduleGame) {
    if (options.isCurrentGame(game)) {
      options.emit('resume')
      return
    }
    if (checking.value) return
    options.error.value = ''
    if (activeTimeTravelDays()) {
      roleGame.value = { game, sessionId: null }
      return
    }
    const session = options.sessionForGame(game)
    if (!session) {
      roleGame.value = { game, sessionId: null }
      return
    }
    checking.value = true
    try {
      const joined = await joinMatchSession(session.id, options.displayName.value)
      const info = await loadMatchScorers(session.id)
      if (!info.scorerId) roleGame.value = { game, sessionId: session.id }
      else if (info.scorerId === joined.link.trackerId) options.emit('join', session.id, trackedSide(game) ?? 'home', game)
      else options.emit('view', session.id)
    } catch (reason) {
      console.error('Failed to open the game.', reason)
      options.error.value = errorMessage(reason)
    } finally {
      checking.value = false
    }
  }

  async function chooseViewer() {
    const target = roleGame.value
    if (!target || roleBusy.value) return
    roleBusy.value = true
    options.error.value = ''
    try {
      const sessionId = target.sessionId
        ?? (await openScheduleSession(target.game.id, scheduleGameState(target.game), options.displayName.value)).link.matchId
      roleGame.value = null
      options.emit('view', sessionId)
    } catch (reason) {
      console.error('Failed to open the game for viewing.', reason)
      options.error.value = errorMessage(reason)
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
        options.emit('join', target.sessionId, trackedSide(target.game) ?? side, target.game)
      } else {
        await startScheduleSession(target.game, side)
      }
    } catch (reason) {
      console.error('Failed to become the scorer.', reason)
      options.error.value = claimMessage(reason)
    } finally {
      roleGame.value = null
      roleBusy.value = false
    }
  }

  return {
    roleGame,
    roleBusy,
    checking,
    trackedSide,
    startVideoReplay,
    tapGame,
    chooseViewer,
    chooseScorer,
  }
}
