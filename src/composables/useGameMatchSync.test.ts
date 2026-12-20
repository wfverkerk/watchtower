// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, createApp, h, onMounted, onUnmounted, reactive, ref, type App } from 'vue'
import { createInitialGameState, type GameAction } from '../domain/game'
import {
  loadDurableMatchEvents,
  loadDurableMatchLink,
  syncDurableQueuedMatchEvents,
  type MatchEvent,
  type MatchLink,
} from '../services/matchEventLog'
import {
  loadDurablePendingMatchSnapshots,
  syncDurableQueuedMatchSnapshots,
  type MatchSnapshot,
} from '../services/matchSnapshots'
import { uploadMatchEvents, uploadMatchSnapshot } from '../services/sharedMatch'
import { ensureAnonymousUser } from '../services/supabaseClient'
import { loadMatchScorers } from '../services/statistics'
import { useGameMatchSync } from './useGameMatchSync'

vi.mock('../services/logger', () => ({ reportError: vi.fn(), reportDebug: vi.fn() }))
vi.mock('../services/supabaseClient', () => ({
  ensureAnonymousUser: vi.fn(async () => 'tracker'),
  isSupabaseConfigured: vi.fn(() => true),
}))
vi.mock('../services/matchEventLog', () => ({
  appendDurableMatchEvents: vi.fn(async () => {}),
  loadDurableMatchEvents: vi.fn(async () => []),
  loadDurableMatchLink: vi.fn(async () => null),
  persistDurableMatchEventsAndGame: vi.fn(async () => {}),
  saveDurableMatchLink: vi.fn(async () => {}),
  syncDurableQueuedMatchEvents: vi.fn(async () => {}),
}))
vi.mock('../services/matchSnapshots', () => ({
  loadDurablePendingMatchSnapshots: vi.fn(async () => []),
  queueDurableMatchSnapshot: vi.fn(async () => {}),
  setDurableMatchSnapshotBase: vi.fn(async () => {}),
  syncDurableQueuedMatchSnapshots: vi.fn(async () => {}),
}))
vi.mock('../services/sharedMatch', () => ({
  joinMatchSession: vi.fn(),
  releaseMatchScorer: vi.fn(),
  uploadMatchEvents: vi.fn(async () => {}),
  uploadMatchSnapshot: vi.fn(async () => {}),
}))
vi.mock('../services/statistics', () => ({
  loadMatchScorers: vi.fn(async () => ({ finishedAt: null, officialTrackerId: null, scorers: [] })),
  restoreMyMatchSnapshot: vi.fn(),
}))
vi.mock('../services/liveMatch', () => ({ currentLiveActions: vi.fn(() => []), loadLiveMatch: vi.fn() }))
vi.mock('../services/matchLiveState', () => ({ buildLiveState: vi.fn(() => ({})), uploadLiveState: vi.fn() }))
vi.mock('../services/durableStorage', () => ({
  compactDurableStorage: vi.fn(async () => {}),
  flushDurableStorage: vi.fn(async () => {}),
  DurableStorageQuotaError: class DurableStorageQuotaError extends Error {},
}))

const action: GameAction = {
  id: 'action',
  playerId: 'player',
  teamId: 'home',
  type: 'score',
  value: 2,
  createdAt: 1,
}
const link: MatchLink = { matchId: 'match', trackerId: 'tracker', displayName: 'Jamie' }
const queuedEvent: MatchEvent = {
  id: 'event',
  matchId: 'match',
  trackerId: 'tracker',
  trackerName: 'Jamie',
  actionId: 'action',
  type: 'action_added',
  action,
  occurredAt: 1,
  synced: false,
}
const queuedSnapshot: MatchSnapshot = {
  matchId: 'match',
  trackerId: 'tracker',
  revision: 1,
  baseRevision: 0,
  teams: [
    { id: 'home', name: 'Home' },
    { id: 'away', name: 'Away' },
  ],
  players: [],
  actions: [],
  matchDate: null,
  catalogTeamId: null,
}

let app: App | undefined

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online })
}

function mount(initialLink: MatchLink | null = link) {
  const game = reactive(createInitialGameState())
  const matchLink = ref<MatchLink | null>(initialLink)
  let sync!: ReturnType<typeof useGameMatchSync>
  app = createApp({
    setup() {
      sync = useGameMatchSync({
        game,
        matchLink,
        selectedTeamId: ref('home'),
        teamSetupOpen: ref(false),
        teamSetupComplete: ref(true),
        storageErrorKey: ref(''),
        currentLocale: computed(() => 'en'),
        translate: (key) => key,
        initializeClock: vi.fn(),
        toggleGame: vi.fn(() => {
          game.gameStarted = !game.gameStarted
        }),
      })
      onMounted(sync.mountLifecycle)
      onUnmounted(sync.unmountLifecycle)
      return () => h('div')
    },
  })
  app.mount(document.body.appendChild(document.createElement('div')))
  return { game, matchLink, sync }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  setOnline(true)
  vi.mocked(loadDurableMatchEvents).mockResolvedValue([])
  vi.mocked(loadDurablePendingMatchSnapshots).mockResolvedValue([])
  vi.mocked(loadDurableMatchLink).mockResolvedValue(null)
  vi.mocked(ensureAnonymousUser).mockResolvedValue('tracker')
  vi.mocked(loadMatchScorers).mockResolvedValue({ finishedAt: null, officialTrackerId: null, scorers: [] })
  vi.mocked(syncDurableQueuedMatchEvents).mockResolvedValue()
  vi.mocked(syncDurableQueuedMatchSnapshots).mockResolvedValue()
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('match sync scheduling', () => {
  it('coalesces repeated schedules into one synchronization', async () => {
    const { sync } = mount()
    sync.completeInitialization()
    sync.scheduleMatchSync()
    sync.scheduleMatchSync()

    await vi.advanceTimersByTimeAsync(250)

    expect(ensureAnonymousUser).toHaveBeenCalledTimes(1)
    expect(sync.matchSyncStatus.value).toBe('synced')
  })

  it('waits offline, then synchronizes from the online lifecycle event', async () => {
    setOnline(false)
    vi.mocked(loadDurableMatchEvents).mockResolvedValue([queuedEvent])
    vi.mocked(syncDurableQueuedMatchEvents).mockImplementation(async (_trackerId, upload) => {
      await upload([queuedEvent])
    })
    const { sync } = mount()

    await sync.loadSharedMatchState()
    expect(sync.matchSyncStatus.value).toBe('offline')

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(sync.matchSyncStatus.value).toBe('offline')
    expect(ensureAnonymousUser).not.toHaveBeenCalled()

    setOnline(true)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(250)
    expect(uploadMatchEvents).toHaveBeenCalled()
    expect(sync.matchSyncStatus.value).toBe('syncing')
  })

  it('reports a tracker conflict without uploading either queue', async () => {
    vi.mocked(loadDurableMatchEvents).mockResolvedValue([queuedEvent])
    vi.mocked(ensureAnonymousUser).mockResolvedValue('other-tracker')
    const { sync } = mount()

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)

    expect(sync.matchSyncStatus.value).toBe('error')
    expect(sync.matchSyncError.value).toContain('different tracker')
    expect(uploadMatchEvents).not.toHaveBeenCalled()
    expect(uploadMatchSnapshot).not.toHaveBeenCalled()
  })
})

describe('match sync retries and races', () => {
  it('retains pending work after upload failure and succeeds on a later schedule', async () => {
    const pending = [queuedEvent]
    vi.mocked(loadDurableMatchEvents).mockResolvedValue(pending)
    vi.mocked(uploadMatchEvents).mockRejectedValueOnce(new Error('network down')).mockResolvedValue()
    const { sync } = mount()

    vi.mocked(syncDurableQueuedMatchEvents).mockImplementation(async (trackerId, upload) => {
      await upload(pending.filter((event) => event.trackerId === trackerId))
      pending.splice(0)
    })

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(sync.matchSyncStatus.value).toBe('error')
    expect(sync.matchSyncError.value).toContain('network down')

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(uploadMatchEvents).toHaveBeenCalledTimes(2)
    expect(sync.matchSyncStatus.value).toBe('synced')
    expect(sync.matchSyncError.value).toBe('')
  })

  it('does not finish a replacement match from an older server status response', async () => {
    let releaseStatus!: (status: { finishedAt: string; officialTrackerId: null; scorers: never[] }) => void
    vi.mocked(loadMatchScorers).mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseStatus = resolve
        }),
    )
    const { game, matchLink: currentLink, sync } = mount()
    game.gameStarted = true

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(loadMatchScorers).toHaveBeenCalledWith('match')

    currentLink.value = { ...link, matchId: 'replacement', trackerId: 'replacement-tracker' }
    releaseStatus({ finishedAt: '2026-01-01T00:00:00Z', officialTrackerId: null, scorers: [] })
    await vi.advanceTimersByTimeAsync(0)

    expect(currentLink.value).toEqual({
      matchId: 'replacement',
      trackerId: 'replacement-tracker',
      displayName: 'Jamie',
    })
    expect(sync.matchSyncStatus.value).toBe('synced')
  })

  it('requests another pass while pending snapshots remain, then settles', async () => {
    let snapshots = [queuedSnapshot]
    vi.mocked(loadDurablePendingMatchSnapshots).mockImplementation(async () => snapshots)
    vi.mocked(syncDurableQueuedMatchSnapshots)
      .mockImplementationOnce(async () => {})
      .mockImplementationOnce(async () => {
        snapshots = []
      })
    const { sync } = mount()

    sync.scheduleMatchSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(sync.matchSyncStatus.value).toBe('syncing')

    await vi.advanceTimersByTimeAsync(250)
    expect(syncDurableQueuedMatchSnapshots).toHaveBeenCalledTimes(2)
    expect(sync.matchSyncStatus.value).toBe('synced')
  })
})
