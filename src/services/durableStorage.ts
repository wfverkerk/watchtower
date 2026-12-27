const databaseName = 'watchtower-local'
const databaseVersion = 1
const recordsStore = 'records'
const metaStore = 'meta'
const migrationMetaKey = 'local-storage-migration-v1'
const cleanupReserveBytes = 5 * 1024 * 1024
const minimumWritableBytes = 256 * 1024

export const durableStorageKeys = [
  'watchtower-game-v1',
  'watchtower-shared-match-v1',
  'watchtower-match-events-v1',
  'watchtower-match-events-recovery-v1',
  'watchtower-match-snapshots-v1',
  'watchtower-local-matches-v1',
] as const

let databasePromise: Promise<IDBDatabase> | undefined
let initializationPromise: Promise<void> | undefined

export type DurableStorageUsage = {
  usage: number | null
  quota: number | null
  remaining: number | null
  pressured: boolean
}

export class DurableStorageQuotaError extends Error {
  constructor(usage: DurableStorageUsage) {
    const remaining = usage.remaining === null ? 'unknown' : `${Math.ceil(usage.remaining / 1024)} KB`
    super(`Local storage is too full to save unsynchronized match data safely (${remaining} remaining).`)
    this.name = 'DurableStorageQuotaError'
  }
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true })
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed.')), {
      once: true,
    })
  })
}

function transactionComplete(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.addEventListener('complete', () => resolve(), { once: true })
    transaction.addEventListener(
      'abort',
      () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.')),
      { once: true },
    )
    transaction.addEventListener(
      'error',
      () => reject(transaction.error ?? new Error('IndexedDB transaction failed.')),
      { once: true },
    )
  })
}

function openDatabase() {
  if (databasePromise) return databasePromise
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'))
      return
    }
    const request = indexedDB.open(databaseName, databaseVersion)
    request.addEventListener(
      'upgradeneeded',
      () => {
        if (!request.result.objectStoreNames.contains(recordsStore)) request.result.createObjectStore(recordsStore)
        if (!request.result.objectStoreNames.contains(metaStore)) request.result.createObjectStore(metaStore)
      },
      { once: true },
    )
    request.addEventListener(
      'success',
      () => {
        request.result.addEventListener('versionchange', () => {
          request.result.close()
          databasePromise = undefined
        })
        resolve(request.result)
      },
      { once: true },
    )
    request.addEventListener(
      'error',
      () => {
        databasePromise = undefined
        reject(request.error ?? new Error('Could not open local match storage.'))
      },
      { once: true },
    )
    request.addEventListener(
      'blocked',
      () => {
        databasePromise = undefined
        reject(new Error('Local match storage is blocked by another open tab.'))
      },
      { once: true },
    )
  })
  return databasePromise
}

// PRELAUNCH_LEGACY_STORAGE: delete this migration block before the first public deployment.
async function migrateDurableStorage(storage: Pick<Storage, 'getItem' | 'removeItem'>) {
  const database = await openDatabase()
  const check = database.transaction(metaStore, 'readonly')
  const migrated = await requestResult(check.objectStore(metaStore).get(migrationMetaKey))
  await transactionComplete(check)
  if (migrated === true) {
    for (const key of durableStorageKeys) storage.removeItem(key)
    return
  }

  const legacy = durableStorageKeys.flatMap((key) => {
    const value = storage.getItem(key)
    return value === null ? [] : [{ key, value }]
  })
  const transaction = database.transaction([recordsStore, metaStore], 'readwrite')
  const complete = transactionComplete(transaction)
  const records = transaction.objectStore(recordsStore)
  for (const entry of legacy) records.put(entry.value, entry.key)
  transaction.objectStore(metaStore).put(true, migrationMetaKey)
  await complete
  for (const key of durableStorageKeys) storage.removeItem(key)
}

export function initializeDurableStorage(storage: Pick<Storage, 'getItem' | 'removeItem'> = window.localStorage) {
  initializationPromise ??= migrateDurableStorage(storage).catch((error) => {
    initializationPromise = undefined
    throw error
  })
  return initializationPromise.then(() => {
    for (const key of durableStorageKeys) storage.removeItem(key)
  })
}

export async function readDurableString(key: string): Promise<string | null> {
  await initializeDurableStorage()
  const database = await openDatabase()
  const transaction = database.transaction(recordsStore, 'readonly')
  const value = await requestResult(transaction.objectStore(recordsStore).get(key))
  await transactionComplete(transaction)
  return typeof value === 'string' ? value : null
}

type CleanupSummary = {
  syncedEvents: number
  submittedMatches: number
  staleSnapshots: number
}

function compactValues(values: Map<string, string | null>) {
  const summary: CleanupSummary = { syncedEvents: 0, submittedMatches: 0, staleSnapshots: 0 }

  const eventsKey = 'watchtower-match-events-v1'
  const eventsRaw = values.get(eventsKey)
  if (eventsRaw) {
    try {
      const events: unknown = JSON.parse(eventsRaw)
      if (Array.isArray(events)) {
        const pending = events.filter((event) => {
          if (typeof event !== 'object' || event === null) return true
          const item = event as Record<string, unknown>
          const confirmed =
            item.synced === true &&
            typeof item.id === 'string' &&
            typeof item.matchId === 'string' &&
            typeof item.trackerId === 'string' &&
            typeof item.actionId === 'string'
          return !confirmed
        })
        summary.syncedEvents = events.length - pending.length
        if (summary.syncedEvents) values.set(eventsKey, JSON.stringify(pending))
      }
    } catch {
      // Invalid recovery data is preserved so a later manual repair remains possible.
    }
  }

  const localMatchesKey = 'watchtower-local-matches-v1'
  const localMatchesRaw = values.get(localMatchesKey)
  if (localMatchesRaw) {
    try {
      const matches: unknown = JSON.parse(localMatchesRaw)
      if (Array.isArray(matches)) {
        const retained = matches.filter((item) => {
          if (typeof item !== 'object' || item === null) return true
          const match = item as Record<string, unknown>
          const submission =
            typeof match.submission === 'object' && match.submission !== null
              ? (match.submission as Record<string, unknown>)
              : null
          const game =
            typeof match.game === 'object' && match.game !== null ? (match.game as Record<string, unknown>) : null
          const completeGame =
            typeof match.id === 'string' &&
            Array.isArray(game?.teams) &&
            Array.isArray(game?.players) &&
            Array.isArray(game?.actions)
          const matchInfo =
            game && typeof game.matchInfo === 'object' && game.matchInfo !== null
              ? (game.matchInfo as Record<string, unknown>)
              : null
          const resultConfirmed = typeof submission?.resultMatchId === 'string'
          const practiceComplete = matchInfo?.kind !== 'practice' || typeof submission?.statisticsTeamId === 'string'
          return !resultConfirmed || !practiceComplete || !completeGame
        })
        summary.submittedMatches = matches.length - retained.length
        if (summary.submittedMatches) values.set(localMatchesKey, JSON.stringify(retained))
      }
    } catch {
      // Invalid archives must remain untouched so their original data is never discarded.
    }
  }

  const snapshotsKey = 'watchtower-match-snapshots-v1'
  const snapshotsRaw = values.get(snapshotsKey)
  if (snapshotsRaw) {
    try {
      const store: unknown = JSON.parse(snapshotsRaw)
      if (typeof store === 'object' && store !== null) {
        const value = store as Record<string, unknown>
        const revisions =
          typeof value.revisions === 'object' && value.revisions !== null
            ? (value.revisions as Record<string, unknown>)
            : null
        const bases =
          typeof value.bases === 'object' && value.bases !== null ? (value.bases as Record<string, unknown>) : null
        const pending = Array.isArray(value.pending) ? value.pending : null
        const linkRaw = values.get('watchtower-shared-match-v1')
        const activeKeys = new Set<string>()
        if (pending) {
          for (const snapshot of pending) {
            if (typeof snapshot !== 'object' || snapshot === null) continue
            const item = snapshot as Record<string, unknown>
            if (typeof item.matchId === 'string' && typeof item.trackerId === 'string') {
              activeKeys.add(`${item.matchId}:${item.trackerId}`)
            }
          }
        }
        if (linkRaw) {
          const link: unknown = JSON.parse(linkRaw)
          if (typeof link === 'object' && link !== null) {
            const item = link as Record<string, unknown>
            if (typeof item.matchId === 'string' && typeof item.trackerId === 'string') {
              activeKeys.add(`${item.matchId}:${item.trackerId}`)
            }
          }
        }
        if (revisions && bases && pending) {
          const nextRevisions = Object.fromEntries(Object.entries(revisions).filter(([key]) => activeKeys.has(key)))
          const nextBases = Object.fromEntries(Object.entries(bases).filter(([key]) => activeKeys.has(key)))
          summary.staleSnapshots = Math.max(
            Object.keys(revisions).length - Object.keys(nextRevisions).length,
            Object.keys(bases).length - Object.keys(nextBases).length,
          )
          if (summary.staleSnapshots) {
            values.set(snapshotsKey, JSON.stringify({ ...value, revisions: nextRevisions, bases: nextBases }))
          }
        }
      }
    } catch {
      // Invalid snapshot data is retained for diagnosis and recovery.
    }
  }

  return { values, summary }
}

async function updateDurableStringsInternal(
  keys: readonly string[],
  update: (values: Map<string, string | null>) => Map<string, string | null>,
) {
  const database = await openDatabase()
  const transaction = database.transaction(recordsStore, 'readwrite')
  const complete = transactionComplete(transaction)
  const store = transaction.objectStore(recordsStore)
  const values = new Map<string, string | null>()
  const storageKeys = new Set<string>([...keys, ...durableStorageKeys])
  await Promise.all(
    [...storageKeys].map(async (key) => {
      const value = await requestResult(store.get(key))
      values.set(key, typeof value === 'string' ? value : null)
    }),
  )
  const previous = new Map(values)
  const next = new Map(values)
  for (const [key, value] of update(new Map(values))) next.set(key, value)
  const compacted = compactValues(next).values
  for (const key of storageKeys) {
    const value = compacted.get(key) ?? null
    if (value === previous.get(key)) continue
    if (typeof value === 'string') store.put(value, key)
    else store.delete(key)
  }
  try {
    await complete
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new DurableStorageQuotaError(await getDurableStorageUsage())
    }
    throw error
  }
}

export async function getDurableStorageUsage(): Promise<DurableStorageUsage> {
  if (!navigator.storage?.estimate) return { usage: null, quota: null, remaining: null, pressured: false }
  const estimate = await navigator.storage.estimate()
  const usage = typeof estimate.usage === 'number' ? estimate.usage : null
  const quota = typeof estimate.quota === 'number' ? estimate.quota : null
  const remaining = usage === null || quota === null ? null : Math.max(0, quota - usage)
  return {
    usage,
    quota,
    remaining,
    pressured: remaining !== null && remaining <= cleanupReserveBytes,
  }
}

export async function compactDurableStorage() {
  await initializeDurableStorage()
  let summary: CleanupSummary = { syncedEvents: 0, submittedMatches: 0, staleSnapshots: 0 }
  await updateDurableStringsInternal(durableStorageKeys, (values) => {
    const result = compactValues(new Map(values))
    summary = result.summary
    return result.values
  })
  return summary
}

async function ensureDurableStorageReserve() {
  let usage = await getDurableStorageUsage()
  if (!usage.pressured) return usage
  await compactDurableStorage()
  usage = await getDurableStorageUsage()
  if (usage.remaining !== null && usage.remaining <= minimumWritableBytes) {
    throw new DurableStorageQuotaError(usage)
  }
  return usage
}

export async function updateDurableStrings(
  keys: readonly string[],
  update: (values: Map<string, string | null>) => Map<string, string | null>,
) {
  await initializeDurableStorage()
  await ensureDurableStorageReserve()
  await updateDurableStringsInternal(keys, update)
}

export async function writeDurableStrings(values: Record<string, string | null>) {
  const keys = Object.keys(values)
  await updateDurableStrings(keys, () => new Map(Object.entries(values)))
}

export async function flushDurableStorage() {
  const database = await openDatabase()
  const transaction = database.transaction(recordsStore, 'readonly')
  const complete = transactionComplete(transaction)
  transaction.objectStore(recordsStore).count()
  await complete
}

export async function requestPersistentStorage() {
  if (!navigator.storage?.persist || !navigator.storage.persisted) return null
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function clearDurableStorage() {
  const database = await openDatabase()
  const transaction = database.transaction([recordsStore, metaStore], 'readwrite')
  const complete = transactionComplete(transaction)
  transaction.objectStore(recordsStore).clear()
  transaction.objectStore(metaStore).clear()
  await complete
}

export async function resetDurableStorageForTests() {
  if (databasePromise) {
    const database = await databasePromise
    database.close()
    databasePromise = undefined
  }
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName)
    request.addEventListener('success', () => resolve(), { once: true })
    request.addEventListener('error', () => reject(request.error), { once: true })
    request.addEventListener('blocked', () => reject(new Error('Could not reset IndexedDB.')), { once: true })
  })
  initializationPromise = undefined
}
