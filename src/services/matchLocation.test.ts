// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MatchLocationError, requestMatchLocation } from './matchLocation'

afterEach(() => vi.unstubAllGlobals())

describe('match location', () => {
  it('requests a fresh high-accuracy position', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({ coords: { latitude: 52.1, longitude: 4.3 } } as GeolocationPosition),
    )
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })

    await expect(requestMatchLocation()).resolves.toEqual({ latitude: 52.1, longitude: 4.3 })
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 15_000,
    })
  })

  it('distinguishes denied permission from unavailable location', async () => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, failure: PositionErrorCallback) =>
      failure({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError),
    )
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })

    await expect(requestMatchLocation()).rejects.toMatchObject<Partial<MatchLocationError>>({ code: 'denied' })
  })
})
