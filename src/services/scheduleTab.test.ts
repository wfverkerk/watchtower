import { describe, expect, it } from 'vitest'
import { loadScheduleTab, saveScheduleTab } from './scheduleTab'

describe('schedule tab storage', () => {
  it('remembers valid tabs and ignores stale values', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    saveScheduleTab('test', storage)
    expect(loadScheduleTab(storage)).toBe('test')
    values.set('watchtower-schedule-tab-v1', 'unknown')
    expect(loadScheduleTab(storage)).toBeNull()
  })
})
