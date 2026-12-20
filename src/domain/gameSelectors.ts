import { foulPeriodGroup } from './gameClock'
import {
  isFoulCoachId,
  type FoulType,
  type GameAction,
  type GameState,
  type RecentAction,
  type TeamStats,
} from './gameTypes'

// Personal fouls (P) count toward the five-foul limit of a field player.
export function getPlayerFouls(actions: GameAction[]) {
  const counts: Record<string, number> = Object.create(null)
  for (const action of actions) {
    if (action.type === 'foul' && action.foulType === 'P' && action.playerId !== null)
      counts[action.playerId] = (counts[action.playerId] ?? 0) + 1
  }
  return counts
}

// Technical fouls, fouls by coaches and bench players, and bench disqualifications never count toward team fouls.
export function countsTowardTeamFouls(action: GameAction) {
  if (action.type !== 'foul' || isFoulCoachId(action.playerId)) return false
  return action.foulType === undefined || action.foulType === 'P' || action.foulType === 'U' || action.foulType === 'D'
}

// A bench disqualification is stored as BD so it does not count toward team fouls, but it is shown as D.
export function foulCode(foulType: FoulType) {
  return foulType === 'BD' ? 'D' : foulType
}

// Numbers each personal foul per player in order: the first is P1, the second P2, and so on.
export function personalFoulNumbers(actions: GameAction[]) {
  const counts = new Map<string, number>()
  const numbers = new Map<string, number>()
  for (const action of actions) {
    if (action.type !== 'foul' || action.foulType !== 'P' || action.playerId === null) continue
    const next = (counts.get(action.playerId) ?? 0) + 1
    counts.set(action.playerId, next)
    numbers.set(action.id, next)
  }
  return numbers
}

export function getPeriodTeamFouls(game: GameState) {
  const period = Math.max(1, game.period ?? 1)
  const group = foulPeriodGroup(period, game.youth ?? false)
  const counts: Record<string, number> = Object.create(null)
  for (const action of game.actions) {
    if (countsTowardTeamFouls(action) && foulPeriodGroup(action.period ?? period, game.youth ?? false) === group) {
      counts[action.teamId] = (counts[action.teamId] ?? 0) + 1
    }
  }
  return counts
}

export function getScore(game: GameState) {
  const pointsByTeam = new Map(game.teams.map((team) => [team.id, 0]))
  for (const action of game.actions) {
    if (action.type === 'score') {
      const points = pointsByTeam.get(action.teamId)
      if (points !== undefined) pointsByTeam.set(action.teamId, points + action.value)
    }
  }

  return game.teams.map((team) => ({
    ...team,
    points: pointsByTeam.get(team.id) ?? 0,
  }))
}

export function getPeriodScores(game: GameState) {
  const currentPeriod = game.period ?? 0
  const periodCount = game.actions.reduce(
    (count, action) => Math.max(count, action.period ?? 0),
    (game.timeline ?? []).reduce((count, event) => Math.max(count, event.period), Math.max(currentPeriod, 0)),
  )
  const periodStarts = [...(game.timeline ?? [])]
    .filter((event) => event.type === 'period_start')
    .sort((a, b) => a.createdAt - b.createdAt)

  return Array.from({ length: periodCount }, (_, index) => {
    const period = index + 1
    const points = new Map(game.teams.map((team) => [team.id, 0]))
    for (const action of game.actions) {
      const inferredPeriod =
        [...periodStarts].reverse().find((event) => event.createdAt <= action.createdAt)?.period ?? currentPeriod
      if (action.type === 'score' && (action.period ?? inferredPeriod) === period) {
        points.set(action.teamId, (points.get(action.teamId) ?? 0) + action.value)
      }
    }
    return {
      period,
      scores: game.teams.map((team) => ({
        id: team.id,
        points: points.get(team.id) ?? 0,
      })),
    }
  })
}

export function getTeamStats(game: GameState): TeamStats[] {
  const stats = game.teams.map((team) => ({
    teamId: team.id,
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    legacyRebounds: 0,
    assists: 0,
    turnovers: 0,
    fouls: 0,
    blocks: 0,
    steals: 0,
    missedShots: 0,
  }))
  const statsByTeam = new Map(stats.map((item) => [item.teamId, item]))

  for (const action of game.actions) {
    const teamStats = statsByTeam.get(action.teamId)
    if (!teamStats) continue

    switch (action.type) {
      case 'offensive_rebound':
        teamStats.offensiveRebounds += 1
        break
      case 'defensive_rebound':
        teamStats.defensiveRebounds += 1
        break
      case 'rebound':
        teamStats.legacyRebounds += 1
        break
      case 'assist':
        teamStats.assists += 1
        break
      case 'turnover':
        teamStats.turnovers += 1
        break
      case 'foul':
        if (countsTowardTeamFouls(action)) teamStats.fouls += 1
        break
      case 'block':
        teamStats.blocks += 1
        break
      case 'steal':
        teamStats.steals += 1
        break
      case 'missed_shot':
        teamStats.missedShots += 1
        break
    }
  }
  return stats
}

export function getRecentActions(game: GameState, limit = 8, unknownPlayerName = '—'): RecentAction[] {
  const playerNamesById = new Map(game.players.map((player) => [player.id, player.name]))
  const assistsByGroup = new Map<string, GameAction>()
  for (const action of game.actions) {
    if (action.type === 'assist' && action.groupId) {
      assistsByGroup.set(action.groupId, action)
    }
  }

  const personalNumbers = personalFoulNumbers(game.actions)
  const scoredGroups = new Set(
    game.actions.filter((action) => action.type === 'score' && action.groupId).map((action) => action.groupId),
  )

  return [...game.actions]
    .reverse()
    .filter((action) => !(action.type === 'assist' && action.groupId && scoredGroups.has(action.groupId)))
    .slice(0, limit)
    .map((action) => ({
      action,
      assistName:
        action.type === 'score' && action.groupId
          ? assistsByGroup.get(action.groupId)?.playerId
            ? (playerNamesById.get(assistsByGroup.get(action.groupId)!.playerId!) ?? unknownPlayerName)
            : ''
          : '',
      ...(action.type === 'score' && action.groupId && assistsByGroup.get(action.groupId)?.playerId
        ? { assistPlayerId: assistsByGroup.get(action.groupId)!.playerId! }
        : {}),
      personalFoulNumber: personalNumbers.get(action.id),
    }))
}

export function getPlayerName(game: GameState, playerId: string, unknownPlayerName = '—') {
  return game.players.find((player) => player.id === playerId)?.name ?? unknownPlayerName
}
