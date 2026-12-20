// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { copyOverrides } from '../i18n/copyOverrides'
import {
  loadAppCopyOverrides,
  localCopyStorageKey,
  resetAllLocalCopy,
  resetLocalCopy,
  saveLocalCopy,
} from './appCopy'

beforeEach(() => {
  window.localStorage.clear()
  copyOverrides.value = {}
})

describe('local app copy', () => {
  it('persists and restores independent language edits in this browser', () => {
    saveLocalCopy('app.home', 'en', 'Home court')
    saveLocalCopy('app.home', 'nl', 'Thuisploeg')
    expect(copyOverrides.value['app.home']).toEqual({ en: 'Home court', nl: 'Thuisploeg' })

    copyOverrides.value = {}
    loadAppCopyOverrides()
    expect(copyOverrides.value['app.home']).toEqual({ en: 'Home court', nl: 'Thuisploeg' })
    expect(JSON.parse(window.localStorage.getItem(localCopyStorageKey)!)).toEqual({
      'app.home': { en: 'Home court', nl: 'Thuisploeg' },
    })
  })

  it('restores one key or all local copy', () => {
    saveLocalCopy('app.home', 'en', 'Home court')
    saveLocalCopy('app.away', 'en', 'Away court')

    resetLocalCopy('app.home')
    expect(copyOverrides.value['app.home']).toBeUndefined()
    expect(copyOverrides.value['app.away']?.en).toBe('Away court')

    resetAllLocalCopy()
    expect(copyOverrides.value).toEqual({})
    expect(window.localStorage.getItem(localCopyStorageKey)).toBe('{}')
  })
})
