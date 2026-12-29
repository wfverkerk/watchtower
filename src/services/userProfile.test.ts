import { describe, expect, it } from 'vitest'
import { loadUserProfile, parseUserProfile, saveUserProfile, userProfileStorageKey } from './userProfile'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

describe('user profile storage', () => {
  it('loads no profile on first use and saves the profile', () => {
    const storage = createStorage()
    const profile = {
      name: 'Jamie',
      locale: 'nl' as const,
      keepScreenAwake: false,
      expertMode: true,
    }

    expect(loadUserProfile(storage)).toBeNull()
    saveUserProfile(profile, storage)
    expect(storage.getItem(userProfileStorageKey)).not.toBeNull()
    expect(loadUserProfile(storage)).toEqual(profile)
  })

  it('rejects invalid names and locales', () => {
    expect(() => parseUserProfile({ name: ' ', locale: 'nl' })).toThrow('invalid format')
    expect(() => parseUserProfile({ name: 'Jamie', locale: 'fr' })).toThrow('invalid format')
  })

  it('strips obsolete profile fields and applies defaults', () => {
    expect(
      parseUserProfile({
        name: 'Jamie',
        description: 'Vader Jamie',
        favoriteTeamIds: ['x12-1'],
        locale: 'nl',
      }),
    ).toEqual({
      name: 'Jamie',
      locale: 'nl',
      keepScreenAwake: true,
      expertMode: false,
    })
    expect(() => parseUserProfile({ name: 'Jamie', locale: 'nl', keepScreenAwake: 'yes' })).toThrow('invalid format')
    expect(() => parseUserProfile({ name: 'Jamie', locale: 'nl', expertMode: 'yes' })).toThrow('invalid format')
  })
})
