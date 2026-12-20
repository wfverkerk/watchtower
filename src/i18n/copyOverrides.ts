import { ref } from 'vue'
import type { AppLocale } from './types'

export type CopyTranslations = Partial<Record<AppLocale, string>>

export const copyOverrides = ref<Record<string, CopyTranslations>>({})

export function copyOverride(locale: AppLocale, key: string) {
  return copyOverrides.value[key]?.[locale]
}

export function replaceCopyOverrides(rows: Array<{ key: string; translations: unknown }>) {
  const next: Record<string, CopyTranslations> = {}
  for (const row of rows) {
    if (!row.key || typeof row.translations !== 'object' || row.translations === null) continue
    const translations: CopyTranslations = {}
    for (const [locale, text] of Object.entries(row.translations)) {
      if (['en', 'nl', 'cs', 'pl', 'el', 'tr'].includes(locale) && typeof text === 'string') {
        translations[locale as AppLocale] = text
      }
    }
    next[row.key] = translations
  }
  copyOverrides.value = next
}
