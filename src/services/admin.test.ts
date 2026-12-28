import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  loadAdminLocationPolicy,
  loadAdminClubChanges,
  loadAdminMatches,
  loadAdminUsageDashboard,
  loadAdminUserDefaults,
  saveAdminLocationPolicy,
  saveAdminUserDefaults,
} from './admin'

const { invoke, from } = vi.hoisted(() => ({ invoke: vi.fn(), from: vi.fn() }))

vi.mock('./supabaseClient', () => ({
  getSupabaseClient: () => ({ functions: { invoke }, from }),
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

  it('loads current-season club changes', async () => {
    invoke.mockResolvedValue({
      data: {
        season: '2026/27',
        added: [{ name: 'Nieuwe Club', sourceLogoUrl: null, logoFile: null }],
        missingThisSeason: [{ name: 'Oude Club', sourceLogoUrl: null, logoFile: 'OUDE.png' }],
      },
      error: null,
    })

    await expect(loadAdminClubChanges('secret')).resolves.toEqual({
      season: '2026/27',
      added: [{ name: 'Nieuwe Club', sourceLogoUrl: null, logoFile: null }],
      missingThisSeason: [{ name: 'Oude Club', sourceLogoUrl: null, logoFile: 'OUDE.png' }],
    })
  })

  it('falls back to public club data while an older admin function is deployed', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'Invalid action.' } })
    from.mockImplementation((table: string) => {
      if (table === 'zoebas_schedule') {
        return {
          select: () => ({
            gte: async () => ({
              data: [
                {
                  home_club: 'Nieuwe Club',
                  away_club: 'Zoebas',
                  home_logo_url: 'https://example.test/club.png',
                  away_logo_url: null,
                },
              ],
              error: null,
            }),
          }),
        }
      }
      return {
        select: async () => ({ data: [{ name: 'Oude Club', logo_file: 'OUDE.png' }], error: null }),
      }
    })

    await expect(loadAdminClubChanges('secret')).resolves.toMatchObject({
      added: [{ name: 'Nieuwe Club', sourceLogoUrl: 'https://example.test/club.png', logoFile: null }],
      missingThisSeason: [{ name: 'Oude Club', sourceLogoUrl: null, logoFile: 'OUDE.png' }],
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
