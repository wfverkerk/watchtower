import { reportError, reportDebug } from '../services/logger'
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import { createInitialGameState, parseGameState, type GameAction, type GameState } from '../domain/game'
import { pauseClock } from '../domain/gameClock'
import { errorMessage } from '../domain/guards'
import {
  appendDurableMatchEvents,
  loadDurableMatchEvents,
  loadDurableMatchLink,
  persistDurableMatchEventsAndGame,
  saveDurableMatchLink,
  syncDurableQueuedMatchEvents,
  type MatchEvent,
  type MatchEventType,
  type MatchLink,
} from '../services/matchEventLog'
import {
  loadDurablePendingMatchSnapshots,
  queueDurableMatchSnapshot,
  setDurableMatchSnapshotBase,
  syncDurableQueuedMatchSnapshots,
} from '../services/matchSnapshots'
import { joinMatchSession, releaseMatchScorer, uploadMatchEvents, uploadMatchSnapshot } from '../services/sharedMatch'
import { ensureAnonymousUser, isSupabaseConfigured } from '../services/supabaseClient'
import { loadMatchScorers, restoreMyMatchSnapshot } from '../services/statistics'
import { currentLiveActions, loadLiveMatch } from '../services/liveMatch'
import { buildLiveState, uploadLiveState, type LiveState } from '../services/matchLiveState'
import { compactDurableStorage, DurableStorageQuotaError, flushDurableStorage } from '../services/durableStorage'
import type { AppLocale } from '../i18n/types'

interface GameMatchSyncOptions {
  game: GameState
  matchLink: Ref<MatchLink | null>
  selectedTeamId: Ref<string>
  teamSetupOpen: Ref<boolean>
  teamSetupComplete: Ref<boolean>
  storageErrorKey: Ref<string>
  currentLocale: Readonly<ComputedRef<AppLocale>>
  translate: (key: string) => string
  initializeClock: () => void
  toggleGame: () => void
}

function makeMatchEvent(action: GameAction, type: MatchEventType, link: MatchLink): MatchEvent {
  return {
    id: crypto.randomUUID(),
    matchId: link.matchId,
    trackerId: link.trackerId,
    trackerName: link.displayName,
    actionId: action.id,
    type,
    action: JSON.parse(JSON.stringify(action)) as GameAction,
    occurredAt: Date.now(),
    synced: false,
  }
}

export function useGameMatchSync({
  game,
  matchLink,
  selectedTeamId,
  teamSetupOpen,
  teamSetupComplete,
  storageErrorKey,
  currentLocale,
  translate,
  initializeClock,
  toggleGame,
}: GameMatchSyncOptions) {
  const matchSyncStatus = ref<'local' | 'offline' | 'syncing' | 'synced' | 'error'>('local')
  const matchSyncError = ref('')
  const matchSyncConfigured = isSupabaseConfigured()
  const initializing = ref(true)
  let previousActions: GameAction[] = []
  let eventWriteTail = Promise.resolve()
  let pendingEventWrites: MatchEvent[] = []
  let syncScheduled = false
  let syncInProgress = false
  let syncRequested = false
  let syncTimer: number | undefined
  let liveStateTimer: number | undefined
  let lastLiveState = ''

  function scheduleMatchSync() {
    if (syncScheduled) return
    if (syncInProgress) {
      syncRequested = true
      return
    }
    syncScheduled = true
    syncTimer = window.setTimeout(() => {
      syncScheduled = false
      syncTimer = undefined
      void syncPendingMatchEvents()
    }, 250)
  }

  function persistMatchEvents(events: MatchEvent[], gameState: GameState) {
    pendingEventWrites.push(...events)
    const batch = [...pendingEventWrites]
    const state = parseGameState(JSON.parse(JSON.stringify(gameState)))
    const batchIds = new Set(batch.map((event) => event.id))
    eventWriteTail = eventWriteTail
      .catch(() => undefined)
      .then(async () => {
        await persistDurableMatchEventsAndGame(batch, state)
        pendingEventWrites = pendingEventWrites.filter((event) => !batchIds.has(event.id))
        matchSyncStatus.value = navigator.onLine ? 'syncing' : 'offline'
        scheduleMatchSync()
      })
    void eventWriteTail.catch((error) => {
      reportError('Failed to store match events locally.', error)
      storageErrorKey.value =
        error instanceof DurableStorageQuotaError ? 'errors.storageFull' : 'errors.saveMatchEvents'
      matchSyncStatus.value = 'error'
    })
  }

  const liveState = computed(() => JSON.stringify(buildLiveState(game)))

  async function pushLiveState() {
    liveStateTimer = undefined
    const link = matchLink.value
    if (!matchSyncConfigured || !link || !navigator.onLine) return
    const serialized = liveState.value
    if (serialized === lastLiveState) return
    try {
      await uploadLiveState(link.matchId, JSON.parse(serialized) as LiveState)
      lastLiveState = serialized
    } catch (error) {
      reportDebug('The live state was not shared.', error)
    }
  }

  function scheduleLiveState() {
    if (!matchLink.value) return
    if (liveStateTimer !== undefined) window.clearTimeout(liveStateTimer)
    liveStateTimer = window.setTimeout(() => void pushLiveState(), 800)
  }

  function markMatchFinished() {
    if (!matchLink.value || matchLink.value.finished) return
    const finishedLink = { ...matchLink.value, finished: true }
    void saveDurableMatchLink(finishedLink).catch((error) => {
      reportError('Failed to save match completion locally.', error)
      storageErrorKey.value = 'errors.saveMatchEvents'
    })
    if (game.gameStarted) toggleGame()
    matchLink.value = finishedLink
  }

  async function syncPendingMatchEvents() {
    if (syncInProgress) {
      syncRequested = true
      return
    }
    const link = matchLink.value
    if (!matchSyncConfigured) return
    syncInProgress = true
    try {
      await eventWriteTail.catch(() => undefined)
      if (pendingEventWrites.length) throw new Error('Local match events could not be saved.')
      await flushDurableStorage()
      const [queuedEvents, queuedSnapshots] = await Promise.all([
        loadDurableMatchEvents(),
        loadDurablePendingMatchSnapshots(),
      ])
      if (!link && !queuedEvents.length && !queuedSnapshots.length) {
        matchSyncStatus.value = 'local'
        matchSyncError.value = ''
        return
      }
      if (!navigator.onLine) {
        matchSyncStatus.value = 'offline'
        return
      }
      const currentTrackerId = await ensureAnonymousUser()
      if (link && currentTrackerId !== link.trackerId) {
        throw new Error('This device is signed in as a different tracker. Rejoin the match to continue syncing.')
      }

      if (queuedEvents.length || queuedSnapshots.length) matchSyncStatus.value = 'syncing'
      matchSyncError.value = ''
      await syncDurableQueuedMatchEvents(currentTrackerId, uploadMatchEvents)
      await syncDurableQueuedMatchSnapshots(currentTrackerId, uploadMatchSnapshot)
      await compactDurableStorage()
      if (link && !link.finished && matchLink.value?.matchId === link.matchId) {
        const status = await loadMatchScorers(link.matchId)
        if (status.finishedAt && matchLink.value?.matchId === link.matchId) markMatchFinished()
      }
      const [remainingEvents, remainingSnapshots] = await Promise.all([
        loadDurableMatchEvents(),
        loadDurablePendingMatchSnapshots(),
      ])
      const hasPending = remainingEvents.some((event) => !event.synced) || remainingSnapshots.length > 0
      matchSyncStatus.value = hasPending ? 'syncing' : matchLink.value ? 'synced' : 'local'
      if (hasPending) syncRequested = true
    } catch (error) {
      reportError('Failed to sync match events.', error)
      matchSyncError.value = errorMessage(error)
      matchSyncStatus.value = 'error'
    } finally {
      syncInProgress = false
      const shouldRunAgain = syncRequested
      syncRequested = false
      if (shouldRunAgain && matchSyncStatus.value !== 'error') scheduleMatchSync()
    }
  }

  async function joinSharedMatch(matchId: string, displayName: string, side: 'home' | 'away' = 'home') {
    if (!matchSyncConfigured) {
      matchSyncError.value = translate('sync.notConfigured')
      return false
    }
    try {
      if (!game.localFinishedAt && !matchLink.value?.finished && (game.period !== undefined || game.actions.length)) {
        throw new Error(translate('sessions.finishFirst'))
      }
      const joined = await joinMatchSession(matchId, displayName)
      const initialGame = parseGameState(joined.gameData, currentLocale.value)
      if ((await loadDurableMatchEvents()).some((event) => event.matchId === joined.link.matchId && !event.synced)) {
        throw new Error('Pending actions must be synchronized before rejoining this match.')
      }
      const sessionTeams = initialGame.teams.map((team) => ({ ...team }))
      const restored = await restoreMyMatchSnapshot(joined.link.matchId, initialGame)
      if (restored.revision === 0 && side === 'away') {
        restored.game.teams = [{ ...restored.game.teams[1] }, { ...restored.game.teams[0] }]
      }
      const awaySide = restored.game.teams[0].id !== sessionTeams[0].id
      if (restored.revision === 0) {
        const live = await loadLiveMatch(joined.link.matchId)
        const opponentId = restored.game.teams[1].id
        restored.game.actions = currentLiveActions(initialGame, live)
          .filter((item) => item.trackerId === live.sourceId)
          .flatMap(({ action }) =>
            !awaySide
              ? [action]
              : action.type === 'score' && action.teamId === opponentId
                ? [{ ...action, playerId: null }]
                : [],
          )
      }
      if (awaySide) {
        restored.game.teams[0].color = sessionTeams[0].color
        restored.game.teams[1].color = sessionTeams[1].color
        restored.game.catalogTeamId = undefined
      }
      const scorerStatus = await loadMatchScorers(joined.link.matchId)
      await setDurableMatchSnapshotBase(joined.link.matchId, joined.link.trackerId, restored.revision)
      const sharedGame = restored.game
      if (scorerStatus.finishedAt) {
        joined.link.finished = true
        sharedGame.gameStarted = false
        if (sharedGame.clock) sharedGame.clock = pauseClock(sharedGame.clock, Date.now())
      }
      initializing.value = true
      game.teams = sharedGame.teams
      game.players = sharedGame.players
      game.actions = sharedGame.actions
      game.gameStarted = sharedGame.gameStarted
      game.period = sharedGame.period
      game.matchInfo = sharedGame.matchInfo
      game.catalogTeamId = sharedGame.catalogTeamId
      game.youth = sharedGame.youth
      game.clock = sharedGame.clock
      game.timeline = sharedGame.timeline ?? []
      game.localMatchId = undefined
      game.localFinishedAt = undefined
      teamSetupOpen.value = false
      teamSetupComplete.value = true
      initializeClock()
      await saveDurableMatchLink(joined.link)
      matchLink.value = joined.link
      if (restored.revision === 0 && game.actions.length) {
        await appendDurableMatchEvents(
          game.actions.map((action) => makeMatchEvent(action, 'action_added', joined.link)),
        )
      }
      selectedTeamId.value = game.teams[0].id
      previousActions = JSON.parse(JSON.stringify(game.actions)) as GameAction[]
      initializing.value = false
      if (matchLink.value) {
        try {
          await queueDurableMatchSnapshot(matchLink.value.matchId, matchLink.value.trackerId, game)
        } catch (error) {
          reportError('Failed to store a match snapshot locally.', error)
          storageErrorKey.value = 'errors.saveMatchEvents'
          matchSyncStatus.value = 'error'
        }
      }
      matchSyncError.value = ''
      matchSyncStatus.value = 'synced'
      scheduleMatchSync()
      return true
    } catch (error) {
      initializing.value = false
      reportError('Failed to join a shared match.', error)
      matchSyncError.value = errorMessage(error)
      matchSyncStatus.value = 'error'
      return false
    }
  }

  async function stopScoring() {
    const link = matchLink.value
    if (!link || link.finished) return false
    await flushDurableStorage()
    const [pendingEvents, pendingSnapshots] = await Promise.all([
      loadDurableMatchEvents(),
      loadDurablePendingMatchSnapshots(),
    ])
    if (matchSyncStatus.value !== 'synced' || pendingEvents.some((event) => !event.synced) || pendingSnapshots.length) {
      matchSyncError.value = translate('roles.stopScoringSyncFirst')
      return false
    }
    try {
      await releaseMatchScorer(link.matchId)
      await saveDurableMatchLink(null)
      matchLink.value = null
      initializing.value = true
      Object.assign(game, createInitialGameState(currentLocale.value))
      initializing.value = false
      game.players = []
      game.actions = []
      game.period = 0
      matchSyncStatus.value = 'local'
      matchSyncError.value = ''
      return true
    } catch (reason) {
      reportError('Failed to release scorer role.', reason)
      matchSyncError.value = errorMessage(reason)
      return false
    }
  }

  async function loadSharedMatchState() {
    try {
      matchLink.value = await loadDurableMatchLink()
      if (matchLink.value?.finished) {
        game.gameStarted = false
        if (game.clock) game.clock = pauseClock(game.clock, Date.now())
      }
      const [queuedEvents, queuedSnapshots] = await Promise.all([
        loadDurableMatchEvents(),
        loadDurablePendingMatchSnapshots(),
      ])
      if (matchLink.value || queuedEvents.length || queuedSnapshots.length) {
        matchSyncStatus.value = !matchSyncConfigured ? 'error' : navigator.onLine ? 'syncing' : 'offline'
        if (!matchSyncConfigured) matchSyncError.value = translate('sync.notConfigured')
      }
    } catch (error) {
      reportError('Failed to load shared-match information.', error)
      storageErrorKey.value = 'errors.loadMatch'
    }
  }

  function completeInitialization() {
    previousActions = JSON.parse(JSON.stringify(game.actions)) as GameAction[]
    initializing.value = false
    if (matchSyncConfigured && navigator.onLine) scheduleMatchSync()
  }

  watch(
    () => game.actions,
    (actions) => {
      const nextActions = JSON.parse(JSON.stringify(actions)) as GameAction[]
      if (initializing.value) {
        previousActions = nextActions
        return
      }

      const link = matchLink.value
      const previousById = new Map(previousActions.map((action) => [action.id, action]))
      const nextById = new Map(nextActions.map((action) => [action.id, action]))
      const events: MatchEvent[] = []
      if (link) {
        for (const previous of previousActions) {
          const current = nextById.get(previous.id)
          if (!current) events.push(makeMatchEvent(previous, 'action_removed', link))
          else if (JSON.stringify(previous) !== JSON.stringify(current)) {
            events.push(makeMatchEvent(current, 'action_updated', link))
          }
        }
        for (const current of nextActions) {
          if (!previousById.has(current.id)) events.push(makeMatchEvent(current, 'action_added', link))
        }
      }
      if (!events.length) {
        previousActions = nextActions
        return
      }

      previousActions = nextActions
      persistMatchEvents(events, game)
    },
    { deep: true, flush: 'sync' },
  )

  watch(
    () => [game.teams, game.players, game.actions, game.matchInfo],
    () => {
      const link = matchLink.value
      if (initializing.value || !link) return
      queueDurableMatchSnapshot(link.matchId, link.trackerId, game)
        .then(() => {
          matchSyncStatus.value = navigator.onLine ? 'syncing' : 'offline'
          scheduleMatchSync()
        })
        .catch((error) => {
          reportError('Failed to store a match snapshot locally.', error)
          storageErrorKey.value = 'errors.saveMatchEvents'
          matchSyncStatus.value = 'error'
        })
    },
    { deep: true, flush: 'sync' },
  )

  watch(liveState, scheduleLiveState)
  watch(
    () => matchLink.value?.matchId,
    () => {
      lastLiveState = ''
      scheduleLiveState()
    },
  )

  function handleOnline() {
    if (matchSyncConfigured) {
      scheduleMatchSync()
      scheduleLiveState()
    }
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (
      pendingEventWrites.length ||
      storageErrorKey.value === 'errors.saveGame' ||
      storageErrorKey.value === 'errors.saveMatchEvents' ||
      storageErrorKey.value === 'errors.storageFull'
    ) {
      event.preventDefault()
    }
  }

  function mountLifecycle() {
    window.addEventListener('online', handleOnline)
    window.addEventListener('beforeunload', handleBeforeUnload)
    scheduleLiveState()
  }

  function unmountLifecycle() {
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('beforeunload', handleBeforeUnload)
    if (syncTimer !== undefined) window.clearTimeout(syncTimer)
    if (liveStateTimer !== undefined) window.clearTimeout(liveStateTimer)
  }

  return {
    matchLink,
    matchSyncStatus,
    matchSyncError,
    matchSyncConfigured,
    initializing,
    markMatchFinished,
    stopScoring,
    joinSharedMatch,
    loadSharedMatchState,
    completeInitialization,
    scheduleMatchSync,
    mountLifecycle,
    unmountLifecycle,
  }
}
