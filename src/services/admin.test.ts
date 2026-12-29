import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  loadAdminLocationPolicy,
  loadAdminMatches,
  loadAdminUsageDashboard,
  loadAdminUserDefaults,
  saveAdminLocationPolicy,
  saveAdminUserDefaults,
} from './admin'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('./supabaseClient', () => ({
  getSupabaseClient: () => ({ functions: { invoke } }),
}))

afterEach(() => vi.clearAllMocks())

describe('admin match responses', () => {
  it('accepts the response from an older edge function deployment', async () => {
    invoke.mockResolvedValue({
      data: [
        {
          id: 'match',
          startsAt: '2026-12-20T17:00:00.000Z',
          createdAt: '2026-12-20T16:45:00.000Z',
          status: 'live',
          teams: [
            { id: 'home', name: 'Thuis', color: '#000' },
            { id: 'away', name: 'Uit', color: '#fff' },
          ],
          homeScore: 10,
          awayScore: 8,
        },
      ],
      error: null,
    })

    await expect(loadAdminMatches('secret')).resolves.toEqual([
      expect.objectContaining({
        id: 'match',
        startedBy: 'Onbekend',
        openEvents: [],
      }),
    ])
  })

  it('loads and validates the location policy', async () => {
    invoke.mockResolvedValue({
      data: { enabled: true, maxDistanceMetres: 250 },
      error: null,
    })

    await expect(loadAdminLocationPolicy('secret')).resolves.toEqual({ enabled: true, maxDistanceMetres: 250 })
    await saveAdminLocationPolicy('secret', { enabled: false, maxDistanceMetres: 500 })
    expect(invoke).toHaveBeenLastCalledWith('admin-matches', {
      body: {
        action: 'location-policy:update',
        password: 'secret',
        enabled: false,
        maxDistanceMetres: 500,
      },
    })
  })

  it('loads and saves user defaults', async () => {
    invoke.mockResolvedValue({
      data: { expertMode: true },
      error: null,
    })

    await expect(loadAdminUserDefaults('secret')).resolves.toEqual({ expertMode: true })
    await saveAdminUserDefaults('secret', { expertMode: true })
    expect(invoke).toHaveBeenLastCalledWith('admin-matches', {
      body: {
        action: 'user-defaults:update',
        password: 'secret',
        expertMode: true,
      },
    })
  })

  it('loads usage analytics for the admin period', async () => {
    invoke.mockResolvedValue({
      data: {
        days: 7,
        eventCount: 4,
        installationCount: 2,
        sessionCount: 3,
        topEvents: [],
        topScreens: [],
        topActions: [],
        funnels: [],
      },
      error: null,
    })

    await expect(loadAdminUsageDashboard('secret', 7)).resolves.toMatchObject({ days: 7, eventCount: 4 })
    expect(invoke).toHaveBeenLastCalledWith('admin-matches', {
      body: { action: 'usage-dashboard', password: 'secret', days: 7 },
    })
  })
})
