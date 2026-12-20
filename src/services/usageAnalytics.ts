import { reportError } from './logger'
import { callRpc as rpc } from './supabaseRpc'
import { activeServerScenario } from './serverScenario'
import { isSupabaseConfigured } from './supabaseClient'

export type UsageEventName =
  'screen_view' | 'button_click' | 'feature_used' | 'flow_step' | 'flow_completed' | 'flow_dropped'

export type UsageEventInput = {
  screen?: string
  action?: string
  flow?: string
  step?: string
}

type UsageEvent = UsageEventInput & {
  installationId: string
  sessionId: string
  eventName: UsageEventName
  occurredAt: string
}

export const usageQueueStorageKey = 'watchtower-usage-events-v1'
const installationStorageKey = 'watchtower-usage-installation-v1'
const sessionStorageKey = 'watchtower-usage-session-v1'
let flushTimer: number | undefined
let flushing = false
let started = false

function readJson(storage: Storage, key: string): unknown {
  const value = storage.getItem(key)
  return value === null ? null : JSON.parse(value)
}

function identifier(storage: Storage, key: string) {
  const saved = storage.getItem(key)
  if (saved && /^[\da-f-]{36}$/i.test(saved)) return saved
  const value = crypto.randomUUID()
  storage.setItem(key, value)
  return value
}

function queue(): UsageEvent[] {
  const value = readJson(window.localStorage, usageQueueStorageKey)
  if (!Array.isArray(value)) return []
  return value.filter(
    (event): event is UsageEvent =>
      typeof event === 'object' &&
      event !== null &&
      typeof (event as Record<string, unknown>).installationId === 'string' &&
      typeof (event as Record<string, unknown>).sessionId === 'string' &&
      typeof (event as Record<string, unknown>).eventName === 'string' &&
      typeof (event as Record<string, unknown>).occurredAt === 'string',
  )
}

export function trackUsage(eventName: UsageEventName, input: UsageEventInput = {}) {
  if (typeof window === 'undefined' || activeServerScenario()) return
  const installationId = identifier(window.localStorage, installationStorageKey)
  const sessionId = identifier(window.sessionStorage, sessionStorageKey)
  const next = [
    ...queue().slice(-199),
    {
      installationId,
      sessionId,
      eventName,
      occurredAt: new Date().toISOString(),
      ...input,
    },
  ]
  try {
    window.localStorage.setItem(usageQueueStorageKey, JSON.stringify(next))
    scheduleUsageFlush()
  } catch (error) {
    reportError('Failed to queue product usage analytics.', error)
  }
}

function scheduleUsageFlush() {
  if (flushTimer !== undefined) window.clearTimeout(flushTimer)
  flushTimer = window.setTimeout(() => {
    void flushUsage()
  }, 1500)
}

export async function flushUsage() {
  if (flushing || activeServerScenario() || !isSupabaseConfigured()) return
  const events = queue()
  if (!events.length) return
  flushing = true
  try {
    await rpc('record_product_usage_events', { p_events: events.slice(0, 100) })
    const current = queue()
    const sent = new Set(
      events
        .slice(0, 100)
        .map((event) => `${event.installationId}:${event.sessionId}:${event.occurredAt}:${event.eventName}`),
    )
    window.localStorage.setItem(
      usageQueueStorageKey,
      JSON.stringify(
        current.filter(
          (event) => !sent.has(`${event.installationId}:${event.sessionId}:${event.occurredAt}:${event.eventName}`),
        ),
      ),
    )
  } catch (error) {
    reportError('Failed to send product usage analytics.', error)
  } finally {
    flushing = false
  }
}

export function startUsageAnalytics() {
  if (started || typeof window === 'undefined') return
  started = true
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-usage-action]') : null
    if (target?.dataset.usageAction)
      trackUsage('button_click', {
        screen: target.dataset.usageScreen,
        action: target.dataset.usageAction,
      })
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushUsage()
  })
  window.addEventListener('pagehide', () => {
    void flushUsage()
  })
  void flushUsage()
}
