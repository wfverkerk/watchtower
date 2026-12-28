import { callRpc } from './supabaseRpc'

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
  const value = await callRpc('match_location_policy')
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
