import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadUserDefaults } from './userDefaults'
import { callRpc } from './supabaseRpc'

vi.mock('./supabaseRpc', () => ({ callRpc: vi.fn() }))
vi.mock('./logger', () => ({ reportWarning: vi.fn() }))

afterEach(() => vi.clearAllMocks())

describe('user defaults', () => {
  it('loads the configured expert mode default', async () => {
    vi.mocked(callRpc).mockResolvedValueOnce({ expertMode: true })

    await expect(loadUserDefaults()).resolves.toEqual({ expertMode: true })
  })

  it('keeps normal mode as the default before the migration is installed', async () => {
    vi.mocked(callRpc).mockRejectedValueOnce(
      new Error('Could not find the function public.user_defaults in the schema cache'),
    )

    await expect(loadUserDefaults()).resolves.toEqual({ expertMode: false })
  })
})
