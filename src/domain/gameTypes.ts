import type { GameClock } from './gameClock'
import type { MatchTimelineEvent } from './matchTimeline'

export type StatType =
  | 'score'
  | 'missed_shot'
  | 'rebound'
  | 'offensive_rebound'
  | 'defensive_rebound'
  | 'assist'
  | 'turnover'
  | 'foul'
  | 'block'
  | 'steal'
export type FoulType = 'P' | 'U' | 'T' | 'D' | 'C' | 'B' | 'BD'
export type TurnoverType =
  | 'turnover'
  | 'second_dribble'
  | 'travel'
  | 'three_seconds'
  | 'eight_seconds'
  | 'five_seconds'
  | 'backcourt_violation'
  | 'carry'
  | 'out_of_bounds'
  | 'kicked_ball'

// club is set when the team name alone does not identify the club, such as a typed practice opponent.
export type Team = { id: string; name: string; color: string; club?: string; zoebas?: boolean }
export type Player = {
  id: string
  name: string
  teamId: string
  jerseyNumber: string
  isOnCourt: boolean
  isParticipating?: boolean
  statisticsPrivate?: boolean
}

// A coach is no longer a team member. Fouls can still be assigned to one fixed coach per team, with the id coach-<teamId>.
export function foulCoachId(teamId: string) {
  return `coach-${teamId}`
}

export function isFoulCoachId(playerId: string | null) {
  return playerId !== null && playerId.startsWith('coach-')
}

export type ShotLocation = { area: 'opponent'; x: number; y: number } | { area: 'own' }
export type GameAction = {
  id: string
  playerId: string | null
  teamId: string
  type: StatType
  value: number
  createdAt: number
  groupId?: string
  shotLocation?: ShotLocation
  foulType?: FoulType
  turnoverType?: TurnoverType
  period?: number
}
export type GameMatchInfo = {
  id: string
  date: string
  startTime: string
  venue: string
  startsAt?: string
  // Practice games are set up by hand, outside the schedule, and have no session window.
  kind?: 'practice'
}
export type GameState = {
  teams: Team[]
  players: Player[]
  actions: GameAction[]
  gameStarted: boolean
  localMatchId?: string
  localFinishedAt?: string
  matchInfo?: GameMatchInfo
  catalogTeamId?: string
  period?: number
  youth?: boolean
  clock?: GameClock
  timeline?: MatchTimelineEvent[]
}
export type TeamStats = {
  teamId: string
  offensiveRebounds: number
  defensiveRebounds: number
  legacyRebounds: number
  assists: number
  turnovers: number
  fouls: number
  blocks: number
  steals: number
  missedShots: number
}
export type RecentAction = {
  action: GameAction
  assistName: string
  assistPlayerId?: string
  personalFoulNumber?: number
}

export const turnoverTypes = [
  'turnover',
  'second_dribble',
  'travel',
  'three_seconds',
  'eight_seconds',
  'five_seconds',
  'backcourt_violation',
  'carry',
  'out_of_bounds',
  'kicked_ball',
] as const satisfies readonly TurnoverType[]

export function isTurnoverType(value: unknown): value is TurnoverType {
  return (turnoverTypes as readonly unknown[]).includes(value)
}

export function isReboundType(type: unknown): type is 'offensive_rebound' | 'defensive_rebound' {
  return type === 'offensive_rebound' || type === 'defensive_rebound'
}
