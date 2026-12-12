import type { GameState } from '../domain/game'
import { isRecord } from '../domain/guards'
import { callRpc } from './supabaseRpc'

const accessStorageKey = 'watchtower-video-replay-access-v1'

type ReplayAccess = {
  token: string
  expiresAt: string
}

function parseAccess(value: unknown): ReplayAccess {
  if (!isRecord(value) || typeof value.token !== 'string'
    || typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt))) {
    throw new Error('Invalid replay access response.')
  }
  return { token: value.token, expiresAt: value.expiresAt }
}

function loadAccess(): ReplayAccess | null {
  try {
    const saved = window.localStorage.getItem(accessStorageKey)
    return saved === null ? null : parseAccess(JSON.parse(saved) as unknown)
  } catch (error) {
    console.error('Failed to load video replay access.', error)
    return null
  }
}

export function hasVideoReplayAccess() {
  const access = loadAccess()
  return access !== null && Date.parse(access.expiresAt) > Date.now()
}

export async function unlockVideoReplay(password: string) {
  const access = parseAccess(await callRpc('unlock_video_replay', { p_password: password }))
  window.localStorage.setItem(accessStorageKey, JSON.stringify(access))
}

export function lockVideoReplay() {
  window.localStorage.removeItem(accessStorageKey)
}

export async function openVideoReplaySession(gameData: GameState, displayName: string) {
  const access = loadAccess()
  if (!access || Date.parse(access.expiresAt) <= Date.now()) {
    throw new Error('Video replay access is locked.')
  }
  const value = await callRpc('open_video_replay_session', {
    p_token: access.token,
    p_game_data: gameData,
    p_display_name: displayName.trim(),
  })
  if (!isRecord(value) || typeof value.match_id !== 'string' || !isRecord(value.game_data)) {
    throw new Error('Invalid replay session response.')
  }
  return { matchId: value.match_id, gameData: value.game_data as GameState }
}
