import { reportError } from '../services/logger'
import { ref, watch, type Ref } from 'vue'
import { createInitialGameState, type GameState } from '../domain/game'
import { errorMessage } from '../domain/guards'
import { gameStartMs, type ScheduleGame } from '../domain/schedule'
import { isZoebasName, withStartingColors } from './teamColors'
import { joinMatchSession, openScheduleSession, transferMatchScorer, type MatchSession } from '../services/sharedMatch'
import { loadMatchScorers } from '../services/statistics'
import { activeTimeTravelDays } from '../services/devClock'
import { trackUsage } from '../services/usageAnalytics'
import { loadMatchLocationPolicy, MatchLocationError, requestMatchLocation } from '../services/matchLocation'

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
  const roleLocationRequired = ref(true)

  watch(roleGame, (target) => {
    if (!target) return
    roleLocationRequired.value = true
    void loadMatchLocationPolicy()
      .then((policy) => {
        if (roleGame.value === target) roleLocationRequired.value = policy.enabled
      })
      .catch((reason) => {
        reportError('Failed to load the match location policy.', reason)
      })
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
        {
          id: 'home',
          name: game.homeTeam,
          ...(game.homeClub ? { club: game.homeClub } : {}),
          zoebas: isZoebasName(game.homeClub) || isZoebasName(game.homeTeam),
        },
        {
          id: 'away',
          name: game.awayTeam,
          ...(game.awayClub ? { club: game.awayClub } : {}),
          zoebas: isZoebasName(game.awayClub) || isZoebasName(game.awayTeam),
        },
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
    if (reason instanceof MatchLocationError) {
      return options.t(`roles.location.${reason.code}`)
    }
    const message = errorMessage(reason)
    if (message.includes('several scorers')) return options.t('roles.claimMultiple')
    if (message.includes('not possible')) return options.t('roles.claimFailed')
    const outside = /within (\d+) metres/i.exec(message)
    if (outside) return options.t('roles.location.tooFar', { distance: Number(outside[1]) })
    if (message.includes('location is unavailable')) return options.t('roles.location.unavailable')
    return message
  }

  async function scorerLocation() {
    const policy = await loadMatchLocationPolicy()
    return policy.enabled ? await requestMatchLocation() : undefined
  }

  async function tapGame(game: ScheduleGame) {
    trackUsage('button_click', { screen: 'schedule', action: 'schedule_game_open' })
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
      else if (info.scorerId === joined.link.trackerId) {
        const location = await scorerLocation()
        await transferMatchScorer(session.id, location)
        options.emit('join', session.id, trackedSide(game) ?? 'home', game)
      } else options.emit('view', session.id)
    } catch (reason) {
      reportError('Failed to open the game.', reason)
      options.error.value = claimMessage(reason)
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
      const sessionId =
        target.sessionId ??
        (await openScheduleSession(target.game.id, scheduleGameState(target.game), options.displayName.value)).link
          .matchId
      roleGame.value = null
      trackUsage('feature_used', { screen: 'schedule', action: 'join_as_viewer' })
      options.emit('view', sessionId)
    } catch (reason) {
      reportError('Failed to open the game for viewing.', reason)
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
      const location = await scorerLocation()
      if (target.sessionId) {
        await transferMatchScorer(target.sessionId, location)
        trackUsage('feature_used', { screen: 'schedule', action: 'join_as_scorer' })
        options.emit('join', target.sessionId, trackedSide(target.game) ?? side, target.game)
      } else {
        const joined = await openScheduleSession(
          target.game.id,
          scheduleGameState(target.game),
          options.displayName.value,
        )
        await transferMatchScorer(joined.link.matchId, location)
        options.emit('join', joined.link.matchId, trackedSide(target.game) ?? side, target.game)
        await options.refresh()
        trackUsage('feature_used', { screen: 'schedule', action: 'join_as_scorer' })
      }
    } catch (reason) {
      reportError('Failed to become the scorer.', reason)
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
    roleLocationRequired,
    trackedSide,
    tapGame,
    chooseViewer,
    chooseScorer,
  }
}
