import type { AppLocale } from '../i18n/types'
import { isRecord } from './guards'
import type { GameClock } from './gameClock'
import { parseMatchTimeline } from './matchTimeline'
import {
  foulCoachId,
  isReboundType,
  isTurnoverType,
  type FoulType,
  type GameAction,
  type GameMatchInfo,
  type GameState,
  type Player,
  type ShotLocation,
  type StatType,
  type Team,
} from './gameTypes'

const statTypes: StatType[] = [
  'score',
  'missed_shot',
  'rebound',
  'offensive_rebound',
  'defensive_rebound',
  'assist',
  'turnover',
  'foul',
  'block',
  'steal',
]
const foulTypes: FoulType[] = ['P', 'U', 'T', 'D', 'C', 'B', 'BD']

export function createInitialGameState(locale: AppLocale = 'nl'): GameState {
  const names = {
    nl: { home: 'Thuis', away: 'Uit', player: 'Speler' },
    en: { home: 'Home', away: 'Away', player: 'Player' },
    cs: { home: 'Domácí', away: 'Hosté', player: 'Hráč' },
    pl: { home: 'Gospodarze', away: 'Goście', player: 'Gracz' },
    el: { home: 'Γηπεδούχοι', away: 'Φιλοξενούμενοι', player: 'Παίκτης' },
    tr: { home: 'Ev sahibi', away: 'Deplasman', player: 'Oyuncu' },
  }[locale]
  const teams: Team[] = [
    { id: 'home', name: names.home, color: '#f26a36' },
    { id: 'away', name: names.away, color: '#5d72d9' },
  ]
  const players = teams.flatMap((team) =>
    Array.from({ length: 5 }, (_, index): Player => ({
      id: `${team.id}-${index + 1}`,
      name: `${names.player} ${index + 1}`,
      teamId: team.id,
      jerseyNumber: String(index + 1),
      isOnCourt: true,
    })),
  )

  return { teams, players, actions: [], gameStarted: false }
}

function isStatType(value: unknown): value is StatType {
  return typeof value === 'string' && statTypes.includes(value as StatType)
}

function isShotLocation(value: unknown): value is ShotLocation {
  if (!isRecord(value)) return false
  if (value.area === 'own') return true
  return (
    value.area === 'opponent' &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    value.x >= 0 &&
    value.x <= 100 &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y) &&
    value.y >= 0 &&
    value.y <= 100
  )
}

// Legacy saves used TF for a technical foul.
function parseFoulType(value: unknown): FoulType | undefined {
  if (value === 'TF') return 'T'
  return foulTypes.find((foulType) => foulType === value)
}

function isUnusedLegacyDemoRoster(players: unknown[], actions: unknown[]) {
  return (
    actions.length === 0 &&
    players.length === 10 &&
    players.every((player, index) => {
      if (!isRecord(player)) return false
      return player.id === `${index < 5 ? 'h' : 'a'}${(index % 5) + 1}` && player.name === `Speler ${(index % 5) + 1}`
    })
  )
}

export function parseGameState(value: unknown, locale: AppLocale = 'nl'): GameState {
  if (
    !isRecord(value) ||
    !Array.isArray(value.teams) ||
    !Array.isArray(value.players) ||
    !Array.isArray(value.actions) ||
    typeof value.gameStarted !== 'boolean'
  ) {
    throw new Error('Opgeslagen wedstrijdgegevens hebben een ongeldig formaat.')
  }

  const teams = value.teams.map((team): Team => {
    if (
      !isRecord(team) ||
      typeof team.id !== 'string' ||
      typeof team.name !== 'string' ||
      typeof team.color !== 'string' ||
      (team.club !== undefined && typeof team.club !== 'string') ||
      (team.zoebas !== undefined && typeof team.zoebas !== 'boolean')
    ) {
      throw new Error('Opgeslagen teamgegevens zijn ongeldig.')
    }
    return {
      id: team.id,
      name: team.name,
      color: team.color,
      ...(team.club ? { club: team.club } : {}),
      ...(team.zoebas ? { zoebas: true } : {}),
    }
  })
  if (teams.length !== 2 || new Set(teams.map((team) => team.id)).size !== 2) {
    throw new Error('Een wedstrijd moet precies twee verschillende teams hebben.')
  }

  // Legacy saves can contain coaches as players; they are dropped and their fouls move to the team's fixed coach.
  const legacyCoachIds = new Map<string, string>()
  for (const player of value.players) {
    if (
      isRecord(player) &&
      player.isCoach === true &&
      typeof player.id === 'string' &&
      typeof player.teamId === 'string'
    ) {
      legacyCoachIds.set(player.id, foulCoachId(player.teamId))
    }
  }
  const rawPlayers = value.players.filter((player) => !(isRecord(player) && player.isCoach === true))
  const rawActions = value.actions.map((action) =>
    isRecord(action) && typeof action.playerId === 'string' && legacyCoachIds.has(action.playerId)
      ? { ...action, playerId: legacyCoachIds.get(action.playerId) }
      : action,
  )
  if (
    value.period === undefined &&
    value.youth === undefined &&
    value.clock === undefined &&
    isUnusedLegacyDemoRoster(rawPlayers, rawActions)
  ) {
    return {
      ...createInitialGameState(locale),
      teams,
      gameStarted: value.gameStarted,
      ...(isGameMatchInfo(value.matchInfo) ? { matchInfo: value.matchInfo } : {}),
    }
  }

  const courtCounts = new Map<string, number>()
  const players = rawPlayers.map((player): Player => {
    if (
      !isRecord(player) ||
      typeof player.id !== 'string' ||
      typeof player.name !== 'string' ||
      typeof player.teamId !== 'string' ||
      (player.statisticsPrivate !== undefined && typeof player.statisticsPrivate !== 'boolean') ||
      (player.isParticipating !== undefined && typeof player.isParticipating !== 'boolean') ||
      !teams.some((team) => team.id === player.teamId)
    ) {
      throw new Error('Opgeslagen spelersgegevens zijn ongeldig.')
    }

    const activeCount = courtCounts.get(player.teamId) ?? 0
    const requestedOnCourt = typeof player.isOnCourt === 'boolean' ? player.isOnCourt : activeCount < 5
    const isOnCourt = requestedOnCourt && player.isParticipating !== false && activeCount < 5
    if (isOnCourt) courtCounts.set(player.teamId, activeCount + 1)

    return {
      id: player.id,
      name: player.name,
      teamId: player.teamId,
      jerseyNumber: typeof player.jerseyNumber === 'string' ? player.jerseyNumber : '',
      isOnCourt,
      ...(player.isParticipating === false ? { isParticipating: false } : {}),
      ...(player.statisticsPrivate === true ? { statisticsPrivate: true } : {}),
    }
  })

  const actions = rawActions.map((action): GameAction => {
    if (
      !isRecord(action) ||
      typeof action.id !== 'string' ||
      (typeof action.playerId !== 'string' &&
        !(
          action.playerId === null &&
          ((action.type === 'score' && action.teamId === teams[1].id) || isReboundType(action.type))
        )) ||
      typeof action.teamId !== 'string' ||
      !teams.some((team) => team.id === action.teamId) ||
      !isStatType(action.type) ||
      typeof action.value !== 'number' ||
      !Number.isFinite(action.value) ||
      typeof action.createdAt !== 'number' ||
      !Number.isFinite(action.createdAt) ||
      (action.groupId !== undefined && typeof action.groupId !== 'string') ||
      (action.shotLocation !== undefined && !isShotLocation(action.shotLocation)) ||
      (action.period !== undefined &&
        (typeof action.period !== 'number' || !Number.isSafeInteger(action.period) || action.period < 1)) ||
      (action.foulType !== undefined && (action.type !== 'foul' || parseFoulType(action.foulType) === undefined)) ||
      (action.turnoverType !== undefined && (action.type !== 'turnover' || !isTurnoverType(action.turnoverType)))
    ) {
      throw new Error('Opgeslagen wedstrijdacties zijn ongeldig.')
    }

    return {
      id: action.id,
      playerId: action.playerId,
      teamId: action.teamId,
      type: action.type,
      value: action.value,
      createdAt: action.createdAt,
      ...(typeof action.groupId === 'string' ? { groupId: action.groupId } : {}),
      ...(isShotLocation(action.shotLocation) ? { shotLocation: action.shotLocation } : {}),
      ...(parseFoulType(action.foulType) ? { foulType: parseFoulType(action.foulType) } : {}),
      ...(isTurnoverType(action.turnoverType) ? { turnoverType: action.turnoverType } : {}),
      ...(typeof action.period === 'number' ? { period: action.period } : {}),
    }
  })

  if (value.matchInfo !== undefined && !isGameMatchInfo(value.matchInfo)) {
    throw new Error('Opgeslagen wedstrijdinformatie is ongeldig.')
  }
  if (value.catalogTeamId !== undefined && typeof value.catalogTeamId !== 'string') {
    throw new Error('Opgeslagen teamidentiteit is ongeldig.')
  }
  if (
    (value.localMatchId !== undefined && (typeof value.localMatchId !== 'string' || !value.localMatchId)) ||
    (value.localFinishedAt !== undefined &&
      (typeof value.localFinishedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.localFinishedAt)) ||
        typeof value.localMatchId !== 'string'))
  ) {
    throw new Error('Opgeslagen lokale wedstrijdidentiteit is ongeldig.')
  }
  if (
    value.period !== undefined &&
    (typeof value.period !== 'number' || !Number.isSafeInteger(value.period) || value.period < 0)
  ) {
    throw new Error('Opgeslagen periode is ongeldig.')
  }
  if (value.youth !== undefined && typeof value.youth !== 'boolean') {
    throw new Error('Opgeslagen wedstrijdtype is ongeldig.')
  }
  if (
    value.clock !== undefined &&
    (!isRecord(value.clock) ||
      (value.clock.phase !== 'period' && value.clock.phase !== 'halftime') ||
      typeof value.clock.remainingMs !== 'number' ||
      !Number.isFinite(value.clock.remainingMs) ||
      value.clock.remainingMs < 0 ||
      (value.clock.deadline !== null &&
        (typeof value.clock.deadline !== 'number' || !Number.isFinite(value.clock.deadline))))
  ) {
    throw new Error('Opgeslagen wedstrijdklok is ongeldig.')
  }
  return {
    teams,
    players,
    actions,
    gameStarted: value.gameStarted,
    ...(typeof value.localMatchId === 'string' ? { localMatchId: value.localMatchId } : {}),
    ...(typeof value.localFinishedAt === 'string' ? { localFinishedAt: value.localFinishedAt } : {}),
    ...(isGameMatchInfo(value.matchInfo) ? { matchInfo: value.matchInfo } : {}),
    ...(typeof value.catalogTeamId === 'string' ? { catalogTeamId: value.catalogTeamId } : {}),
    ...(typeof value.period === 'number' ? { period: value.period } : {}),
    ...(typeof value.youth === 'boolean' ? { youth: value.youth } : {}),
    ...(isRecord(value.clock) ? { clock: value.clock as GameClock } : {}),
    ...(value.timeline !== undefined ? { timeline: parseMatchTimeline(value.timeline) } : {}),
  }
}

function isGameMatchInfo(value: unknown): value is GameMatchInfo {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    typeof value.startTime === 'string' &&
    /^\d{2}:\d{2}$/.test(value.startTime) &&
    typeof value.venue === 'string' &&
    (value.startsAt === undefined ||
      (typeof value.startsAt === 'string' && Number.isFinite(Date.parse(value.startsAt)))) &&
    (value.kind === undefined || value.kind === 'practice')
  )
}

export function fullTeamName(team: Pick<Team, 'name' | 'club'>) {
  return team.club && team.club !== team.name ? `${team.club} ${team.name}` : team.name
}

export function isPracticeGame(game: Pick<GameState, 'matchInfo'>) {
  return game.matchInfo?.kind === 'practice'
}

export function canStartGame(game: GameState) {
  return game.teams.every((team) => {
    const teamPlayers = game.players.filter((player) => player.teamId === team.id && player.isParticipating !== false)
    const active = teamPlayers.filter((player) => player.isOnCourt).length
    return active >= 2 && active <= 5 && teamPlayers.every((player) => player.jerseyNumber !== '')
  })
}

export function startNextPeriod(game: GameState, playerIds: string[]) {
  const players = game.players.filter(
    (player) => player.teamId === game.teams[0].id && player.isParticipating !== false,
  )
  const selected = new Set(playerIds)
  if (
    selected.size < 2 ||
    selected.size > 5 ||
    selected.size !== playerIds.length ||
    !playerIds.every((id) => players.some((player) => player.id === id))
  ) {
    return false
  }
  for (const player of players) player.isOnCourt = selected.has(player.id)
  game.period = (game.period ?? 1) + 1
  game.gameStarted = true
  return true
}
