// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

const realtime = vi.hoisted(() => ({
  status: (_value: string) => {},
  matchLoads: 0,
  removed: vi.fn(),
}))

vi.mock('./serverScenario', () => ({
  activeServerScenario: () => null,
  scenarioTrackerId: 'scenario',
}))

vi.mock('./supabaseClient', () => ({
  ensureAnonymousUser: vi.fn(),
  getSupabaseClient: () => {
    const channel = {
      on: () => channel,
      subscribe: (callback: (status: string) => void) => {
        realtime.status = callback
        return channel
      },
    }
    const from = (table: string) => {
      if (table === 'shared_matches') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => {
                realtime.matchLoads++
                return {
                  data: { owner_id: 'owner', scorer_id: 'scorer', live_tracker_id: 'scorer', finished_at: null },
                  error: null,
                }
              },
            }),
          }),
        }
      }
      if (table === 'match_live_state') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              range: async () => ({ data: [], error: null }),
            }),
          }),
        }),
      }
    }
    return { from, channel: () => channel, removeChannel: realtime.removed }
  },
}))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  realtime.matchLoads = 0
})

describe('viewer match fallback refresh', () => {
  it('reloads periodically and when the app comes online, then stops after cleanup', async () => {
    vi.useFakeTimers()
    const { watchViewerMatch } = await import('./viewerMatch')
    const onChange = vi.fn()
    const cleanup = await watchViewerMatch('match', onChange, vi.fn())

    realtime.status('SUBSCRIBED')
    await vi.waitFor(() => expect(realtime.matchLoads).toBe(1))

    await vi.advanceTimersByTimeAsync(10_000)
    expect(realtime.matchLoads).toBe(2)

    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(realtime.matchLoads).toBe(3))

    cleanup()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(realtime.matchLoads).toBe(3)
    expect(realtime.removed).toHaveBeenCalledOnce()
  })
})
