import { describe, expect, it } from 'vitest'
import { messages } from './messages'
import { appLocales } from './types'
import { copyOverrides } from './copyOverrides'
import { useLocale } from './useLocale'
import copyUsage from 'virtual:copy-usage'

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('messages', () => {
  it('has the same keys in every locale', () => {
    const reference = flattenKeys(messages.nl).sort()
    for (const locale of appLocales) {
      expect(flattenKeys(messages[locale]).sort(), locale).toEqual(reference)
    }
  })

  it('uses single-word foul labels in the picker', () => {
    for (const locale of appLocales) {
      for (const label of Object.values(messages[locale].picker.foulTypes)) {
        expect(label).toMatch(/^\S+$/u)
      }
    }
  })

  it('uses persisted copy overrides without changing placeholders', () => {
    copyOverrides.value = {
      'scoreboard.period': { en: 'Round {count}', nl: 'Ronde {count}' },
    }
    const { locale, t } = useLocale()
    const previous = locale.value
    locale.value = 'en'
    expect(t('scoreboard.period', { count: 3 })).toBe('Round 3')
    locale.value = 'nl'
    expect(t('scoreboard.period', { count: 3 })).toBe('Ronde 3')
    locale.value = previous
    copyOverrides.value = {}
  })

  it('uses common overrides for every compatible alias', () => {
    copyOverrides.value = {
      'common.cancel': { en: 'Discard' },
    }
    const { locale, t } = useLocale()
    const previous = locale.value
    locale.value = 'en'
    expect(t('userProfile.cancel')).toBe('Discard')
    expect(t('teamSetup.cancel')).toBe('Discard')
    expect(t('sessions.cancelPick')).toBe('Discard')
    locale.value = previous
    copyOverrides.value = {}
  })

  it('records source locations for the copy editor', () => {
    expect(copyUsage['app.unknownPlayer']).toContainEqual(expect.stringContaining('src/pages/LiveMatchPage.vue:'))
    expect(copyUsage['teamSetup.chooseMatch']).toContainEqual(expect.stringContaining('src/'))
  })
})
