import { reportError } from './logger'
import { copyOverride, copyOverrides, replaceCopyOverrides } from '../i18n/copyOverrides'
import { isAppLocale, type AppLocale } from '../i18n/types'

export const localCopyStorageKey = 'watchtower-copy-v1'

type StoredCopy = Record<string, Partial<Record<AppLocale, string>>>

function readStoredCopy(): StoredCopy {
  if (typeof window === 'undefined') return {}
  const raw = window.localStorage.getItem(localCopyStorageKey)
  if (!raw) return {}
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved local copy has an invalid format.')
  }

  const result: StoredCopy = {}
  for (const [key, translations] of Object.entries(value)) {
    if (typeof translations !== 'object' || translations === null) continue
    const validTranslations: Partial<Record<AppLocale, string>> = {}
    for (const [locale, text] of Object.entries(translations)) {
      if (isAppLocale(locale) && typeof text === 'string') validTranslations[locale] = text
    }
    if (Object.keys(validTranslations).length) result[key] = validTranslations
  }
  return result
}

export function loadAppCopyOverrides() {
  try {
    const stored = readStoredCopy()
    replaceCopyOverrides(Object.entries(stored).map(([key, translations]) => ({ key, translations })))
  } catch (error) {
    reportError('Failed to load local copy overrides.', error)
  }
}

export function saveLocalCopy(key: string, locale: AppLocale, text: string) {
  const next = {
    ...copyOverrides.value,
    [key]: { ...(copyOverrides.value[key] ?? {}), [locale]: text },
  }
  window.localStorage.setItem(localCopyStorageKey, JSON.stringify(next))
  copyOverrides.value = next
}

export function resetLocalCopy(key: string) {
  const next = { ...copyOverrides.value }
  delete next[key]
  window.localStorage.setItem(localCopyStorageKey, JSON.stringify(next))
  copyOverrides.value = next
}

export function resetAllLocalCopy() {
  window.localStorage.setItem(localCopyStorageKey, '{}')
  copyOverrides.value = {}
}

export function hasLocalCopy(key: string, locale?: AppLocale) {
  return locale ? copyOverride(locale, key) !== undefined : Boolean(copyOverrides.value[key])
}
