import { messages } from './messages'
import { appLocales, type AppLocale } from './types'
import { canonicalCopyKey, commonCopyAliases } from './commonCopy'

export type CopyEntry = {
  key: string
  translations: Record<AppLocale, string>
}

export function flattenedMessages(): CopyEntry[] {
  const result: CopyEntry[] = []
  const commonEntries = new Map<string, CopyEntry>()
  const visit = (value: unknown, key: string) => {
    if (typeof value !== 'object' || value === null) {
      if (typeof value !== 'string') return
      const commonKey = canonicalCopyKey(key)
      if (commonKey.startsWith('common.')) {
        if (!commonEntries.has(commonKey)) {
          const translations = Object.fromEntries(appLocales.map((locale) => [
            locale,
            readMessage(locale, key),
          ])) as Record<AppLocale, string>
          commonEntries.set(commonKey, { key: commonKey, translations })
        }
        return
      }
      result.push({ key, translations: readTranslations(key) })
      return
    }
    for (const child of Object.keys(value)) visit((value as Record<string, unknown>)[child], key ? `${key}.${child}` : child)
  }
  visit(messages.en, '')
  const commonKeys = Object.keys(commonCopyAliases)
  for (const commonKey of commonKeys) {
    if (!commonEntries.has(commonKey)) throw new Error(`Missing common copy source: ${commonKey}`)
  }
  return [...commonKeys.map((key) => commonEntries.get(key)!), ...result]
}

export function readMessage(locale: AppLocale, key: string) {
  let value: unknown = messages[locale]
  for (const part of key.split('.')) {
    if (typeof value !== 'object' || value === null || !(part in value)) return ''
    value = (value as Record<string, unknown>)[part]
  }
  return typeof value === 'string' ? value : ''
}

function readTranslations(key: string) {
  return Object.fromEntries(appLocales.map((locale) => [
    locale,
    readMessage(locale, key),
  ])) as Record<AppLocale, string>
}
