import { reportError } from './logger'
import { isTurnoverType, type GameAction, type GameState, type ShotLocation } from '../domain/game'
import { errorMessage, isRecord } from '../domain/guards'
import { readDurableString, updateDurableStrings, writeDurableStrings } from './durableStorage'
import { gameStorageKey } from './gameStorage'

export const matchLinkStorageKey = 'watchtower-shared-match-v1'
export const matchEventsStorageKey = 'watchtower-match-events-v1'
export const invalidMatchEventsStorageKey = 'watchtower-match-events-recovery-v1'

export type MatchLink = {
  matchId: string
  trackerId: string
  displayName: string
  finished?: boolean
}

export type MatchEventType = 'action_added' | 'action_updated' | 'action_removed'

export type MatchEvent = {
  id: string
  matchId: string
  trackerId: string
  trackerName: string
  actionId: string
  type: MatchEventType
  action: GameAction
  occurredAt: number
  synced: boolean
}

type StringStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const statTypes = new Set<string>([
  'score',
  'missed_shot',
  'rebound',
  'offensive_rebound',
  'defensive_rebound',
  'assist',
  'turnover',
  'foul',
  'block',
  'steal',
])

function isShotLocation(value: unknown): value is ShotLocation {
  if (!isRecord(value)) return false
  if (value.area === 'own') return true
  return (
    value.area === 'opponent' &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    value.x >= 0 &&
    value.x <= 100 &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y) &&
    value.y >= 0 &&
    value.y <= 100
  )
}

export function isGameAction(value: unknown): value is GameAction {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (typeof value.playerId === 'string' ||
      (value.playerId === null &&
        (value.type === 'score' || value.type === 'offensive_rebound' || value.type === 'defensive_rebound'))) &&
    typeof value.teamId === 'string' &&
    typeof value.type === 'string' &&
    statTypes.has(value.type) &&
    typeof value.value === 'number' &&
    Number.isFinite(value.value) &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(value.createdAt) &&
    (value.groupId === undefined || typeof value.groupId === 'string') &&
    (value.shotLocation === undefined || isShotLocation(value.shotLocation)) &&
    (value.period === undefined ||
      (typeof value.period === 'number' && Number.isSafeInteger(value.period) && value.period >= 1)) &&
    (value.turnoverType === undefined || (value.type === 'turnover' && isTurnoverType(value.turnoverType)))
  )
}

function isMatchEvent(value: unknown): value is MatchEvent {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.matchId === 'string' &&
    typeof value.trackerId === 'string' &&
    typeof value.trackerName === 'string' &&
    typeof value.actionId === 'string' &&
    (value.type === 'action_added' || value.type === 'action_updated' || value.type === 'action_removed') &&
    isGameAction(value.action) &&
    value.actionId === value.action.id &&
    typeof value.occurredAt === 'number' &&
    Number.isFinite(value.occurredAt) &&
    typeof value.synced === 'boolean'
  )
}

function recoverInvalidMatchEvents(raw: string, validEvents: MatchEvent[], storage: StringStorage): MatchEvent[] {
  storage.setItem(
    invalidMatchEventsStorageKey,
    JSON.stringify({
      previous: storage.getItem(invalidMatchEventsStorageKey),
      raw,
    }),
  )
  storage.setItem(matchEventsStorageKey, JSON.stringify(validEvents))
  reportError(`Invalid match events were preserved in ${invalidMatchEventsStorageKey}; valid events will continue.`)
  return validEvents
}

// PRELAUNCH_LEGACY_STORAGE: the localStorage API through syncQueuedMatchEvents is migration-only.
export function loadMatchLink(storage: StringStorage = window.localStorage): MatchLink | null {
  const saved = storage.getItem(matchLinkStorageKey)
  if (saved === null) return null
  const value: unknown = JSON.parse(saved)
  if (
    !isRecord(value) ||
    typeof value.matchId !== 'string' ||
    typeof value.trackerId !== 'string' ||
    typeof value.displayName !== 'string' ||
    (value.finished !== undefined && typeof value.finished !== 'boolean')
  ) {
    throw new Error('Saved shared-match information has an invalid format.')
  }
  return {
    matchId: value.matchId,
    trackerId: value.trackerId,
    displayName: value.displayName,
    ...(value.finished === true ? { finished: true } : {}),
  }
}

export function saveMatchLink(link: MatchLink | null, storage: StringStorage = window.localStorage) {
  if (link) storage.setItem(matchLinkStorageKey, JSON.stringify(link))
  else storage.removeItem(matchLinkStorageKey)
}

export function loadMatchEvents(storage: StringStorage = window.localStorage): MatchEvent[] {
  const saved = storage.getItem(matchEventsStorageKey)
  if (saved === null) return []
  let decoded: unknown
  try {
    decoded = JSON.parse(saved)
  } catch {
    return recoverInvalidMatchEvents(saved, [], storage)
  }
  if (!Array.isArray(decoded)) return recoverInvalidMatchEvents(saved, [], storage)

  const events = decoded.filter(isMatchEvent)
  if (events.length !== decoded.length) {
    const invalidEvents = decoded.filter((event) => !isMatchEvent(event))
    return recoverInvalidMatchEvents(JSON.stringify(invalidEvents), events, storage)
  }
  return events
}

export function saveMatchEvents(events: MatchEvent[], storage: StringStorage = window.localStorage) {
  storage.setItem(matchEventsStorageKey, JSON.stringify(events))
}

export function appendMatchEvents(events: MatchEvent[], storage: StringStorage = window.localStorage) {
  const savedEvents = loadMatchEvents(storage)
  saveMatchEvents([...savedEvents, ...events], storage)
}

export function removeMatchEvents(ids: string[], storage: StringStorage = window.localStorage) {
  const idSet = new Set(ids)
  const events = loadMatchEvents(storage).filter((event) => !idSet.has(event.id))
  saveMatchEvents(events, storage)
}

export async function syncQueuedMatchEvents(
  trackerId: string,
  upload: (events: MatchEvent[]) => Promise<void>,
  storage: StringStorage = window.localStorage,
) {
  const events = loadMatchEvents(storage)
  const completed = events.filter((event) => event.trackerId === trackerId && event.synced)
  if (completed.length)
    removeMatchEvents(
      completed.map((event) => event.id),
      storage,
    )

  const pending = events.filter((event) => event.trackerId === trackerId && !event.synced)
  const matchIds = [...new Set(pending.map((event) => event.matchId))]
  const failures: unknown[] = []
  for (const matchId of matchIds) {
    const batch = pending.filter((event) => event.matchId === matchId)
    try {
      await upload(batch)
      removeMatchEvents(
        batch.map((event) => event.id),
        storage,
      )
    } catch (error) {
      failures.push(error)
    }
  }
  if (events.some((event) => event.trackerId !== trackerId && !event.synced)) {
    failures.push(new Error('Queued events belong to a different tracker. Sign in as that tracker to sync them.'))
  }
  if (failures.length) {
    throw new AggregateError(failures, failures.map((error) => errorMessage(error)).join('; '))
  }
}

async function loadDurableMatchEventsRaw(): Promise<string | null> {
  return readDurableString(matchEventsStorageKey)
}

export async function loadDurableMatchLink(): Promise<MatchLink | null> {
  const saved = await readDurableString(matchLinkStorageKey)
  if (saved === null) return null
  const value: unknown = JSON.parse(saved)
  if (
    !isRecord(value) ||
    typeof value.matchId !== 'string' ||
    typeof value.trackerId !== 'string' ||
    typeof value.displayName !== 'string' ||
    (value.finished !== undefined && typeof value.finished !== 'boolean')
  ) {
    throw new Error('Saved shared-match information has an invalid format.')
  }
  return {
    matchId: value.matchId,
    trackerId: value.trackerId,
    displayName: value.displayName,
    ...(value.finished === true ? { finished: true } : {}),
  }
}

export async function saveDurableMatchLink(link: MatchLink | null) {
  await writeDurableStrings({ [matchLinkStorageKey]: link ? JSON.stringify(link) : null })
}

function parseDurableEvents(raw: string | null): { events: MatchEvent[]; recovered: string | null } {
  if (raw === null) return { events: [], recovered: null }
  let decoded: unknown
  try {
    decoded = JSON.parse(raw)
  } catch {
    return { events: [], recovered: raw }
  }
  if (!Array.isArray(decoded)) return { events: [], recovered: raw }
  const events = decoded.filter(isMatchEvent)
  if (events.length !== decoded.length) {
    return { events, recovered: JSON.stringify(decoded.filter((event) => !isMatchEvent(event))) }
  }
  return { events, recovered: null }
}

export async function loadDurableMatchEvents(): Promise<MatchEvent[]> {
  const raw = await loadDurableMatchEventsRaw()
  const parsed = parseDurableEvents(raw)
  if (parsed.recovered === null) return parsed.events
  await updateDurableStrings(
    [matchEventsStorageKey, invalidMatchEventsStorageKey],
    (values) =>
      new Map([
        [matchEventsStorageKey, JSON.stringify(parsed.events)],
        [
          invalidMatchEventsStorageKey,
          JSON.stringify({
            previous: values.get(invalidMatchEventsStorageKey) ?? null,
            raw: parsed.recovered,
          }),
        ],
      ]),
  )
  reportError(`Invalid match events were preserved in ${invalidMatchEventsStorageKey}; valid events will continue.`)
  return parsed.events
}

export async function appendDurableMatchEvents(events: MatchEvent[]) {
  await updateDurableStrings([matchEventsStorageKey], (values) => {
    const saved = parseDurableEvents(values.get(matchEventsStorageKey) ?? null).events
    const byId = new Map(saved.map((event) => [event.id, event]))
    for (const event of events) byId.set(event.id, event)
    return new Map([[matchEventsStorageKey, JSON.stringify([...byId.values()])]])
  })
}

export async function persistDurableMatchEventsAndGame(events: MatchEvent[], game: GameState) {
  await updateDurableStrings([matchEventsStorageKey, gameStorageKey], (values) => {
    const saved = parseDurableEvents(values.get(matchEventsStorageKey) ?? null).events
    const byId = new Map(saved.map((event) => [event.id, event]))
    for (const event of events) byId.set(event.id, event)
    return new Map([
      [matchEventsStorageKey, JSON.stringify([...byId.values()])],
      [gameStorageKey, JSON.stringify(game)],
    ])
  })
}

export async function removeDurableMatchEvents(ids: string[]) {
  const idSet = new Set(ids)
  await updateDurableStrings([matchEventsStorageKey], (values) => {
    const saved = parseDurableEvents(values.get(matchEventsStorageKey) ?? null).events
    return new Map([[matchEventsStorageKey, JSON.stringify(saved.filter((event) => !idSet.has(event.id)))]])
  })
}

export async function syncDurableQueuedMatchEvents(trackerId: string, upload: (events: MatchEvent[]) => Promise<void>) {
  const events = await loadDurableMatchEvents()
  await removeDurableMatchEvents(
    events.filter((event) => event.trackerId === trackerId && event.synced).map((event) => event.id),
  )

  const pending = events.filter((event) => event.trackerId === trackerId && !event.synced)
  const failures: unknown[] = []
  for (const matchId of new Set(pending.map((event) => event.matchId))) {
    const batch = pending.filter((event) => event.matchId === matchId)
    try {
      await upload(batch)
      await removeDurableMatchEvents(batch.map((event) => event.id))
    } catch (error) {
      failures.push(error)
    }
  }
  if (events.some((event) => event.trackerId !== trackerId && !event.synced)) {
    failures.push(new Error('Queued events belong to a different tracker. Sign in as that tracker to sync them.'))
  }
  if (failures.length) throw new AggregateError(failures, failures.map((error) => errorMessage(error)).join('; '))
}
