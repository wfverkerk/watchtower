// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callRpc } from './supabaseRpc'
import { flushUsage, trackUsage, usageQueueStorageKey } from './usageAnalytics'

vi.mock('./supabaseRpc', () => ({ callRpc: vi.fn() }))
vi.mock('./supabaseClient', () => ({ isSupabaseConfigured: () => true }))
vi.mock('./serverScenario', () => ({ activeServerScenario: () => null }))

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  vi.mocked(callRpc).mockReset().mockResolvedValue(null)
})

describe('usage analytics', () => {
  it('queues anonymized events and drains them after a successful batch', async () => {
    trackUsage('button_click', { screen: 'schedule', action: 'test_games' })
    const queued = JSON.parse(window.localStorage.getItem(usageQueueStorageKey)!)
    expect(queued[0]).toEqual(
      expect.objectContaining({ eventName: 'button_click', screen: 'schedule', action: 'test_games' }),
    )
    expect(queued[0]).not.toHaveProperty('matchId')

    await flushUsage()
    expect(callRpc).toHaveBeenCalledWith('record_product_usage_events', { p_events: expect.any(Array) })
    expect(JSON.parse(window.localStorage.getItem(usageQueueStorageKey)!)).toEqual([])
  })
})
