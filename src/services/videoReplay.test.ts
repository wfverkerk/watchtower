// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialGameState } from '../domain/game'
import { callRpc } from './supabaseRpc'
import { hasVideoReplayAccess, lockVideoReplay, openVideoReplaySession, unlockVideoReplay } from './videoReplay'

vi.mock('./supabaseRpc', () => ({ callRpc: vi.fn() }))

afterEach(() => {
  window.localStorage.clear()
  vi.resetAllMocks()
})

describe('video replay access', () => {
  it('unlocks with a server-issued, expiring token without storing the password', async () => {
    vi.mocked(callRpc).mockResolvedValueOnce({
      token: 'token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    })

    await unlockVideoReplay('test input')

    expect(callRpc).toHaveBeenCalledWith('unlock_video_replay', { p_password: 'test input' })
    expect(hasVideoReplayAccess()).toBe(true)
    expect(window.localStorage.getItem('watchtower-video-replay-access-v1')).not.toContain('test input')
  })

  it('rejects expired access and allows locking it again', () => {
    window.localStorage.setItem('watchtower-video-replay-access-v1', JSON.stringify({
      token: 'token',
      expiresAt: new Date(Date.now() - 1).toISOString(),
    }))
    expect(hasVideoReplayAccess()).toBe(false)
    lockVideoReplay()
    expect(window.localStorage.getItem('watchtower-video-replay-access-v1')).toBeNull()
  })

  it('creates a separate replay session with the saved token', async () => {
    window.localStorage.setItem('watchtower-video-replay-access-v1', JSON.stringify({
      token: 'token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }))
    const game = createInitialGameState()
    vi.mocked(callRpc).mockResolvedValueOnce({ match_id: 'replay', game_data: game })

    await expect(openVideoReplaySession(game, ' Scorer ')).resolves.toEqual({ matchId: 'replay', gameData: game })
    expect(callRpc).toHaveBeenCalledWith('open_video_replay_session', {
      p_token: 'token',
      p_game_data: game,
      p_display_name: 'Scorer',
    })
  })
})
