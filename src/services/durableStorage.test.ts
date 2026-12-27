// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialGameState } from '../domain/game'
import { gameStorageKey, saveDurableGameState } from './gameStorage'
import {
  invalidMatchEventsStorageKey,
  appendDurableMatchEvents,
  loadDurableMatchEvents,
  persistDurableMatchEventsAndGame,
  syncDurableQueuedMatchEvents,
  type MatchEvent,
} from './matchEventLog'
import {
  durableStorageKeys,
  DurableStorageQuotaError,
  initializeDurableStorage,
  readDurableString,
  resetDurableStorageForTests,
  writeDurableStrings,
} from './durableStorage'
import { loadDurableLocalMatches, saveDurableLocalMatch, updateDurableLocalMatchSubmission } from './localMatches'
import {
  loadDurablePendingMatchSnapshots,
  queueDurableMatchSnapshot,
  syncDurableQueuedMatchSnapshots,
} from './matchSnapshots'

function event(id: string): MatchEvent {
  return {
    id,
    matchId: 'match',
    trackerId: 'tracker',
    trackerName: 'Scorer',
    actionId: id,
    type: 'action_added',
    action: {
      id,
      playerId: 'home-1',
      teamId: 'home',
      type: 'assist',
      value: 1,
      createdAt: 1,
    },
    occurredAt: 1,
    synced: false,
  }
}

beforeEach(async () => {
  window.localStorage.clear()
  await resetDurableStorageForTests()
})

afterEach(async () => {
  Reflect.deleteProperty(navigator, 'storage')
  await resetDurableStorageForTests()
})

describe('durable local storage', () => {
  it('migrates critical legacy records once and then removes the stale copies', async () => {
    window.localStorage.setItem(gameStorageKey, JSON.stringify(createInitialGameState()))
    await initializeDurableStorage()

    expect(await readDurableString(gameStorageKey)).not.toBeNull()
    expect(durableStorageKeys.every((key) => window.localStorage.getItem(key) === null)).toBe(true)

    window.localStorage.setItem(gameStorageKey, JSON.stringify({ stale: true }))
    await initializeDurableStorage()
    expect(await readDurableString(gameStorageKey)).toContain('"teams"')
    expect(window.localStorage.getItem(gameStorageKey)).toBeNull()
  })

  it('serializes concurrent outbox appends without losing events', async () => {
    await initializeDurableStorage()
    await Promise.all([
      appendDurableMatchEvents([event('one')]),
      appendDurableMatchEvents([event('two')]),
      appendDurableMatchEvents([event('one')]),
    ])

    expect((await loadDurableMatchEvents()).map((item) => item.id).sort()).toEqual(['one', 'two'])
  })

  it('keeps an event queued after upload failure and removes it only after acknowledgement', async () => {
    await initializeDurableStorage()
    await appendDurableMatchEvents([event('one')])

    await expect(
      syncDurableQueuedMatchEvents('tracker', async () => {
        throw new Error('offline')
      }),
    ).rejects.toThrow('offline')
    expect((await loadDurableMatchEvents()).map((item) => item.id)).toEqual(['one'])

    await syncDurableQueuedMatchEvents('tracker', async () => {})
    expect(await loadDurableMatchEvents()).toEqual([])
  })

  it('preserves events created while an IndexedDB batch is uploading', async () => {
    await initializeDurableStorage()
    await appendDurableMatchEvents([event('old')])

    await syncDurableQueuedMatchEvents('tracker', async () => {
      await appendDurableMatchEvents([event('new')])
    })
    expect((await loadDurableMatchEvents()).map((item) => item.id)).toEqual(['new'])
  })

  it('atomically coalesces snapshots while retaining the latest state', async () => {
    await initializeDurableStorage()
    const first = createInitialGameState()
    const second = createInitialGameState()
    second.actions = [
      {
        id: 'score',
        playerId: 'home-1',
        teamId: 'home',
        type: 'score',
        value: 2,
        createdAt: 1,
      },
    ]

    await Promise.all([
      queueDurableMatchSnapshot('match', 'tracker', first),
      queueDurableMatchSnapshot('match', 'tracker', second),
    ])
    const snapshots = await loadDurablePendingMatchSnapshots()
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0].revision).toBe(2)
    expect(snapshots[0].actions).toHaveLength(1)
  })

  it('keeps a newer snapshot created while the older IndexedDB snapshot is uploading', async () => {
    await initializeDurableStorage()
    const game = createInitialGameState()
    await queueDurableMatchSnapshot('match', 'tracker', game)

    await syncDurableQueuedMatchSnapshots('tracker', async () => {
      game.players[0].name = 'Updated locally'
      await queueDurableMatchSnapshot('match', 'tracker', game)
    })

    const snapshots = await loadDurablePendingMatchSnapshots()
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]).toMatchObject({ revision: 2, baseRevision: 1 })
  })

  it('stores full current game state independently of localStorage', async () => {
    await initializeDurableStorage()
    const game = createInitialGameState()
    game.period = 3
    await saveDurableGameState(game)

    window.localStorage.clear()
    expect(JSON.parse((await readDurableString(gameStorageKey))!)).toMatchObject({ period: 3 })
  })

  it('stores an action and current state in one durable transaction', async () => {
    await initializeDurableStorage()
    const game = createInitialGameState()
    game.actions = [event('one').action]
    await persistDurableMatchEventsAndGame([event('one')], game)

    expect(await loadDurableMatchEvents()).toHaveLength(1)
    expect(JSON.parse((await readDurableString(gameStorageKey))!).actions).toHaveLength(1)
  })

  it('removes only server-confirmed local matches during automatic compaction', async () => {
    await initializeDurableStorage()
    const ordinary = createInitialGameState()
    ordinary.matchInfo = {
      id: 'ordinary',
      date: '2026-01-01',
      startTime: '12:00',
      venue: '',
      startsAt: '2026-01-01T11:00:00Z',
    }
    const practice = structuredClone(ordinary)
    practice.matchInfo = { ...practice.matchInfo!, id: 'practice', kind: 'practice' }
    await saveDurableLocalMatch({ id: 'ordinary', finishedAt: '2026-01-01T13:00:00Z', game: ordinary })
    await saveDurableLocalMatch({ id: 'practice', finishedAt: '2026-01-01T13:00:00Z', game: practice })

    await updateDurableLocalMatchSubmission('ordinary', {
      trackerId: 'tracker',
      targetMatchId: null,
      resultMatchId: 'server-ordinary',
    })
    await updateDurableLocalMatchSubmission('practice', {
      trackerId: 'tracker',
      targetMatchId: null,
      resultMatchId: 'server-practice',
    })

    expect((await loadDurableLocalMatches()).map((match) => match.id)).toEqual(['practice'])
    await updateDurableLocalMatchSubmission('practice', {
      trackerId: 'tracker',
      targetMatchId: null,
      resultMatchId: 'server-practice',
      statisticsTeamId: 'x12-1',
    })
    expect(await loadDurableLocalMatches()).toEqual([])
  })

  it('never compacts pending events or unsubmitted local matches', async () => {
    await initializeDurableStorage()
    const pending = event('pending')
    await appendDurableMatchEvents([pending, { ...event('synced'), synced: true }])
    await saveDurableLocalMatch({
      id: 'local',
      finishedAt: '2026-01-01T13:00:00Z',
      game: createInitialGameState(),
    })

    await saveDurableGameState(createInitialGameState())
    expect((await loadDurableMatchEvents()).map((item) => item.id)).toEqual(['pending'])
    expect((await loadDurableLocalMatches()).map((match) => match.id)).toEqual(['local'])
  })

  it('preserves corrupt event data in the IndexedDB recovery record', async () => {
    await initializeDurableStorage()
    const valid = event('valid')
    await writeDurableStrings({
      [invalidMatchEventsStorageKey]: null,
      'watchtower-match-events-v1': JSON.stringify([valid, { id: 'broken' }]),
    })

    expect((await loadDurableMatchEvents()).map((item) => item.id)).toEqual(['valid'])
    expect(JSON.parse(JSON.parse((await readDurableString(invalidMatchEventsStorageKey))!).raw)).toEqual([
      { id: 'broken' },
    ])
  })

  it('refuses writes below the safety reserve without replacing existing data', async () => {
    await initializeDurableStorage()
    const existing = createInitialGameState()
    existing.period = 2
    await saveDurableGameState(existing)
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: vi.fn(async () => ({ usage: 1_000_000, quota: 1_001_000 })) },
    })

    const next = createInitialGameState()
    next.period = 4
    await expect(saveDurableGameState(next)).rejects.toBeInstanceOf(DurableStorageQuotaError)
    expect(JSON.parse((await readDurableString(gameStorageKey))!)).toMatchObject({ period: 2 })
  })
})
