// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { activeTimeTravelDays, devNow } from './devClock'

afterEach(() => {
  window.history.replaceState({}, '', '/')
  vi.restoreAllMocks()
})

describe('development time travel', () => {
  it('moves the development clock to the next day', () => {
    window.history.replaceState({}, '', '/?timeTravel=tomorrow')
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 18, 20, 30).getTime())
    expect(activeTimeTravelDays()).toBe(1)
    const now = new Date(devNow())
    expect([now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()]).toEqual([
      2026, 11, 19, 20, 30,
    ])
  })

  it('supports signed day offsets and ignores invalid values', () => {
    window.history.replaceState({}, '', '/?timeTravel=-2')
    expect(activeTimeTravelDays()).toBe(-2)
    window.history.replaceState({}, '', '/?timeTravel=next-week')
    expect(activeTimeTravelDays()).toBe(0)
  })
})
