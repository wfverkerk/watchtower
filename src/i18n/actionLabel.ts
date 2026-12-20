import { foulCode, type GameAction, type StatType, type TurnoverType } from '../domain/game'
import type { AppLocale } from './types'

type TranslationKey =
  | 'actions.scoreOne'
  | 'actions.scoreFew'
  | 'actions.scoreOther'
  | 'actions.missedOne'
  | 'actions.missedFew'
  | 'actions.missedOther'
  | 'actions.offensiveRebound'
  | 'actions.defensiveRebound'
  | 'actions.rebound'
  | 'actions.assist'
  | 'actions.turnover'
  | 'actions.secondDribble'
  | 'actions.travel'
  | 'actions.threeSeconds'
  | 'actions.eightSeconds'
  | 'actions.fiveSeconds'
  | 'actions.backcourtViolation'
  | 'actions.carry'
  | 'actions.outOfBounds'
  | 'actions.kickedBall'
  | 'actions.foul'
  | 'actions.personalFoul'
  | 'actions.technicalFoul'
  | 'actions.unsportsmanlikeFoul'
  | 'actions.disqualifyingFoul'
  | 'actions.block'
  | 'actions.steal'

const pluralRules: Record<AppLocale, Intl.PluralRules> = {
  nl: new Intl.PluralRules('nl'),
  en: new Intl.PluralRules('en'),
  cs: new Intl.PluralRules('cs'),
  pl: new Intl.PluralRules('pl'),
  el: new Intl.PluralRules('el'),
  tr: new Intl.PluralRules('tr'),
}

function pointsKey(prefix: 'score' | 'missed', value: number, locale: AppLocale): TranslationKey {
  const category = pluralRules[locale].select(value)
  const suffix = category === 'one' ? 'One' : category === 'few' ? 'Few' : 'Other'
  return `actions.${prefix}${suffix}` as TranslationKey
}

const actionKeys: Partial<Record<StatType, TranslationKey>> = {
  offensive_rebound: 'actions.offensiveRebound',
  defensive_rebound: 'actions.defensiveRebound',
  rebound: 'actions.rebound',
  assist: 'actions.assist',
  turnover: 'actions.turnover',
  foul: 'actions.foul',
  block: 'actions.block',
  steal: 'actions.steal',
}

const turnoverTypeKeys: Record<TurnoverType, TranslationKey> = {
  turnover: 'actions.turnover',
  second_dribble: 'actions.secondDribble',
  travel: 'actions.travel',
  three_seconds: 'actions.threeSeconds',
  eight_seconds: 'actions.eightSeconds',
  five_seconds: 'actions.fiveSeconds',
  backcourt_violation: 'actions.backcourtViolation',
  carry: 'actions.carry',
  out_of_bounds: 'actions.outOfBounds',
  kicked_ball: 'actions.kickedBall',
}

export function turnoverTypeLabelKey(type: TurnoverType): TranslationKey {
  return turnoverTypeKeys[type]
}

// Official abbreviations shown on the turnover buttons.
const turnoverTypeAbbreviations: Record<TurnoverType, string> = {
  turnover: 'TO',
  second_dribble: 'DD',
  travel: 'TRAV',
  carry: 'CA',
  out_of_bounds: 'OOB',
  backcourt_violation: 'BC',
  kicked_ball: 'KB',
  three_seconds: '3S',
  five_seconds: '5S',
  eight_seconds: '8S',
}

export function turnoverTypeAbbreviation(type: TurnoverType): string {
  return turnoverTypeAbbreviations[type]
}

type LabelTranslation = { key: TranslationKey; params?: Record<string, string | number> }

function foulTranslation(
  action: Pick<GameAction, 'foulType'> & { playerId?: string | null },
  personalFoulNumber?: number,
): LabelTranslation {
  if (action.foulType === 'P')
    return { key: 'actions.personalFoul' as const, params: { number: personalFoulNumber ?? '' } }
  if (action.foulType === 'U') return { key: 'actions.unsportsmanlikeFoul' as const, params: undefined }
  // Every D is a disqualifying foul, also when a coach or bench player commits it. Only C and B are technical.
  if (action.foulType === 'D' || action.foulType === 'BD')
    return { key: 'actions.disqualifyingFoul' as const, params: undefined }
  return { key: 'actions.technicalFoul' as const, params: { code: foulCode(action.foulType ?? 'T') } }
}

export function getActionTranslation(
  action: Pick<GameAction, 'type' | 'value' | 'foulType' | 'turnoverType'> & { playerId?: string | null },
  locale: AppLocale,
  personalFoulNumber?: number,
): LabelTranslation {
  if (action.type === 'score') {
    return { key: pointsKey('score', action.value, locale), params: { value: action.value } }
  }
  if (action.type === 'missed_shot') {
    return { key: pointsKey('missed', action.value, locale), params: { value: action.value } }
  }
  if (action.type === 'foul' && action.foulType) {
    return foulTranslation(action, personalFoulNumber)
  }
  if (action.type === 'turnover' && action.turnoverType) {
    return { key: turnoverTypeKeys[action.turnoverType], params: undefined }
  }

  return { key: actionKeys[action.type] ?? 'actions.rebound', params: undefined }
}
