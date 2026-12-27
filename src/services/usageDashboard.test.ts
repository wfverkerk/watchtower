import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callRpc } from './supabaseRpc'
import { loadUsageDashboard } from './usageDashboard'

vi.mock('./supabaseRpc', () => ({ callRpc: vi.fn() }))

beforeEach(() => vi.mocked(callRpc).mockReset())

describe('usage dashboard', () => {
  it('loads aggregate metrics and flow drop-offs', async () => {
    vi.mocked(callRpc).mockResolvedValue({
      days: 30,
      eventCount: 14,
      installationCount: 4,
      sessionCount: 7,
      topEvents: [{ key: 'button_click', count: 8 }],
      topScreens: [{ key: 'schedule', count: 6 }],
      topActions: [{ key: 'schedule_tab_test', count: 3 }],
      funnels: [{ flow: 'team_setup', steps: [{ step: 'stepPlayers', count: 4, drops: 1 }] }],
    })
    await expect(loadUsageDashboard()).resolves.toEqual(
      expect.objectContaining({
        eventCount: 14,
        topActions: [{ key: 'schedule_tab_test', count: 3 }],
        funnels: [{ flow: 'team_setup', steps: [{ step: 'stepPlayers', count: 4, drops: 1 }] }],
      }),
    )
  })
})
