import { reportError } from './logger'
export type ScheduleTab = 'mine' | 'all' | 'test'

export const scheduleTabStorageKey = 'watchtower-schedule-tab-v1'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export function loadScheduleTab(storage: Storage = window.localStorage): ScheduleTab | null {
  try {
    const value = storage.getItem(scheduleTabStorageKey)
    return value === 'mine' || value === 'all' || value === 'test' ? value : null
  } catch (error) {
    reportError('Failed to load the selected schedule tab.', error)
    return null
  }
}

export function saveScheduleTab(tab: ScheduleTab, storage: Storage = window.localStorage) {
  try {
    storage.setItem(scheduleTabStorageKey, tab)
  } catch (error) {
    reportError('Failed to save the selected schedule tab.', error)
  }
}
