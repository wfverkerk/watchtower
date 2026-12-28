import { callRpc } from './supabaseRpc'
import { reportWarning } from './logger'

export type MatchLocation = {
  latitude: number
  longitude: number
}

export type MatchLocationErrorCode = 'unavailable' | 'denied' | 'timeout'

export class MatchLocationError extends Error {
  readonly code: MatchLocationErrorCode

  constructor(code: MatchLocationErrorCode) {
    super(`Match location could not be determined: ${code}`)
    this.code = code
  }
}

export type MatchLocationPolicy = {
  enabled: boolean
  maxDistanceMetres: number
}

export async function loadMatchLocationPolicy(): Promise<MatchLocationPolicy> {
  let value: unknown
  try {
    value = await callRpc('match_location_policy')
  } catch (reason) {
    if (!isMissingMatchLocationRpc(reason, 'match_location_policy')) throw reason
    reportWarning('The match location migration is not installed; location restrictions are disabled.', reason)
    return { enabled: false, maxDistanceMetres: 100 }
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('maxDistanceMetres' in value) ||
    typeof value.maxDistanceMetres !== 'number' ||
    !Number.isInteger(value.maxDistanceMetres) ||
    value.maxDistanceMetres < 1 ||
    value.maxDistanceMetres > 10_000
  ) {
    throw new Error('The match location policy returned invalid data.')
  }
  return { enabled: value.enabled, maxDistanceMetres: value.maxDistanceMetres }
}

export function isMissingMatchLocationRpc(reason: unknown, name: string) {
  const message = reason instanceof Error ? reason.message : String(reason)
  return message.includes(name) && (message.includes('Could not find the function') || message.includes('schema cache'))
}

export function requestMatchLocation(): Promise<MatchLocation> {
  if (!navigator.geolocation) return Promise.reject(new MatchLocationError('unavailable'))
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) reject(new MatchLocationError('denied'))
        else if (error.code === error.TIMEOUT) reject(new MatchLocationError('timeout'))
        else reject(new MatchLocationError('unavailable'))
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    )
  })
}
