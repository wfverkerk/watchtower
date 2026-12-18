import type { GameAction } from './game'
import type { StatisticsMatch, StatisticsPlayer } from '../services/statistics'

export type PlayerStats = {
  points: number
  assists: number
  rebounds: number
  turnovers: number
  fouls: number
  blocks: number
  steals: number
  madeShots: number
  missedShots: number
}

export type ShootingSplit = { made: number; attempted: number }

export type PlayerBoxScore = PlayerStats & {
  offensiveRebounds: number
  defensiveRebounds: number
  fieldGoals: ShootingSplit
  twoPointers: ShootingSplit
  threePointers: ShootingSplit
  freeThrows: ShootingSplit
}

export const statKeys = ['points', 'assists', 'rebounds', 'turnovers', 'fouls', 'blocks', 'steals', 'madeShots', 'missedShots'] as const
export type PlayerStatKey = typeof statKeys[number]

export function calculatePlayerStats(actions: GameAction[], playerId: string): PlayerStats {
  const stats: PlayerStats = { points: 0, assists: 0, rebounds: 0, turnovers: 0, fouls: 0, blocks: 0, steals: 0, madeShots: 0, missedShots: 0 }
  for (const action of actions) {
    if (action.playerId !== playerId) continue
    switch (action.type) {
      case 'score': stats.points += action.value; stats.madeShots++; break
      case 'assist': stats.assists++; break
      case 'rebound':
      case 'offensive_rebound':
      case 'defensive_rebound': stats.rebounds++; break
      case 'turnover': stats.turnovers++; break
      case 'foul': stats.fouls++; break
      case 'block': stats.blocks++; break
      case 'steal': stats.steals++; break
      case 'missed_shot': stats.missedShots++; break
    }
  }
  return stats
}

export function calculatePlayerBoxScore(actions: GameAction[], playerId: string): PlayerBoxScore {
  const stats = calculatePlayerStats(actions, playerId)
  const result: PlayerBoxScore = {
    ...stats,
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    fieldGoals: { made: 0, attempted: 0 },
    twoPointers: { made: 0, attempted: 0 },
    threePointers: { made: 0, attempted: 0 },
    freeThrows: { made: 0, attempted: 0 },
  }

  for (const action of actions) {
    if (action.playerId !== playerId) continue
    if (action.type === 'offensive_rebound') result.offensiveRebounds++
    if (action.type === 'defensive_rebound') result.defensiveRebounds++
    if (action.type !== 'score' && action.type !== 'missed_shot') continue

    const made = action.type === 'score'
    const split = action.value === 1 ? result.freeThrows
      : action.value === 2 ? result.twoPointers
        : action.value === 3 ? result.threePointers
          : null
    if (!split) continue
    split.attempted++
    if (made) split.made++
    if (action.value !== 1) {
      result.fieldGoals.attempted++
      if (made) result.fieldGoals.made++
    }
  }

  return result
}

export function shotPercentage(split: ShootingSplit) {
  return split.attempted ? Math.round(split.made * 100 / split.attempted) : 0
}

export function matchPlayerId(match: Pick<StatisticsMatch, 'links'>, localId: string, roster: StatisticsPlayer[]) {
  const explicit = match.links[localId]
  if (explicit) return explicit
  return roster.find((player) => localId === `home-${player.id}` && !Object.values(match.links).includes(player.id))?.id ?? null
}

export function playerMatchStats(match: StatisticsMatch, playerId: string, roster: StatisticsPlayer[]) {
  const localPlayer = match.game.players.find((player) =>
    player.teamId === match.game.teams[0].id
    && matchPlayerId(match, player.id, roster) === playerId)
  return localPlayer
    ? calculatePlayerStats(match.game.actions.filter((action) => action.teamId === match.game.teams[0].id), localPlayer.id)
    : null
}

export function sumPlayerStats(items: PlayerStats[]) {
  const total = calculatePlayerStats([], '')
  for (const item of items) for (const key of statKeys) total[key] += item[key]
  return total
}
