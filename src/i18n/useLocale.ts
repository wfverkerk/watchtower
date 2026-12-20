import { reportError } from '../services/logger'
import { ref } from 'vue'
import { messages } from './messages'
import { isAppLocale, type AppLocale } from './types'
import { regulationPeriods } from '../domain/gameClock'
import { copyOverride } from './copyOverrides'
import { canonicalCopyKey } from './commonCopy'

export const localeStorageKey = 'watchtower-locale-v1'

function getInitialLocale(): AppLocale {
  if (typeof window === 'undefined') return 'nl'

  try {
    const savedLocale = window.localStorage.getItem(localeStorageKey)
    if (savedLocale && isAppLocale(savedLocale)) return savedLocale
  } catch {
    return 'nl'
  }

  return 'nl'
}

const currentLocale = ref<AppLocale>(getInitialLocale())

function translate(key: string, params: Record<string, string | number> = {}) {
  let resolvedMessage = copyOverride(currentLocale.value, canonicalCopyKey(key))
  if (resolvedMessage === undefined) {
    let message: unknown = messages[currentLocale.value]
    for (const part of key.split('.')) {
      if (typeof message !== 'object' || message === null || !(part in message)) {
        message = undefined
        break
      }
      message = (message as Record<string, unknown>)[part]
    }
    if (typeof message === 'string') resolvedMessage = message
    else {
      reportError(`Missing translation: ${currentLocale.value}.${key}`)
      resolvedMessage = key
    }
  }

  return resolvedMessage.replace(/\{(\w+)\}/g, (placeholder: string, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder,
  )
}

export function useLocale() {
  function formatPeriod(period: number, youth: boolean, shortQuarter = false) {
    const limit = regulationPeriods(youth)
    if (period > limit) return translate('scoreboard.overtime', { count: period - limit })
    return translate(youth ? 'scoreboard.period' : shortQuarter ? 'lineup.quarter' : 'scoreboard.quarter', {
      count: period,
    })
  }

  function displayTeamName(team: { id: string; name: string }) {
    const defaultNames =
      team.id === 'home'
        ? ['Thuis', 'Home', 'Domácí', 'Gospodarze', 'Γηπεδούχοι', 'Ev sahibi']
        : team.id === 'away'
          ? ['Uit', 'Away', 'Hosté', 'Goście', 'Φιλοξενούμενοι', 'Deplasman']
          : []
    if (defaultNames.includes(team.name)) return translate(team.id === 'home' ? 'app.home' : 'app.away')
    return team.name
  }

  function displayPlayerName(name: string) {
    const defaultPlayer = /^(?:Speler|Player|Hráč|Gracz|Παίκτης|Oyuncu) (\d+)$/.exec(name)
    return defaultPlayer ? translate('app.defaultPlayer', { number: defaultPlayer[1] }) : name
  }

  return { locale: currentLocale, t: translate, displayTeamName, displayPlayerName, formatPeriod }
}

export function saveLocale(locale: AppLocale) {
  window.localStorage.setItem(localeStorageKey, locale)
}

export { appLocales, getIntlLocale, isAppLocale, localeFlags, localeLabels, type AppLocale } from './types'
