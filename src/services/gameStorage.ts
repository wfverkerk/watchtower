import { parseGameState, type GameState } from '../domain/game'
import type { AppLocale } from '../i18n/types'
import { readDurableString, writeDurableStrings } from './durableStorage'

export const gameStorageKey = 'watchtower-game-v1'

type GameStorage = Pick<Storage, 'getItem' | 'setItem'>

// PRELAUNCH_LEGACY_STORAGE: remove before the first public deployment.
export function loadGameState(
  locale: AppLocale = 'nl',
  storage: GameStorage = window.localStorage,
): GameState | null {
  const savedState = storage.getItem(gameStorageKey)
  return savedState === null ? null : parseGameState(JSON.parse(savedState) as unknown, locale)
}

export function saveGameState(game: GameState, storage: GameStorage = window.localStorage) {
  storage.setItem(gameStorageKey, JSON.stringify(game))
}

export async function loadDurableGameState(locale: AppLocale = 'nl'): Promise<GameState | null> {
  const savedState = await readDurableString(gameStorageKey)
  return savedState === null ? null : parseGameState(JSON.parse(savedState) as unknown, locale)
}

export async function saveDurableGameState(game: GameState) {
  await writeDurableStrings({ [gameStorageKey]: JSON.stringify(game) })
}
