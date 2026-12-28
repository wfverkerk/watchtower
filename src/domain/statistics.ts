import type { GameAction, GameState } from './game'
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
export type ShootingBenchmark = 'twoPoint' | 'threePoint' | 'freeThrow'
export type ShootingBenchmarkLevel = 'danger' | 'warning' | 'success' | 'gold'

const shootingBenchmarkThresholds: Record<ShootingBenchmark, [number, number, number]> = {
  twoPoint: [30, 40, 50],
  threePoint: [20, 30, 40],
  freeThrow: [60, 70, 90],
}

export function shootingBenchmarkLevel(percentage: number, benchmark: ShootingBenchmark): ShootingBenchmarkLevel {
  const [danger, warning, gold] = shootingBenchmarkThresholds[benchmark]
  if (percentage < danger) return 'danger'
  if (percentage < warning) return 'warning'
  if (percentage < gold) return 'success'
  return 'gold'
}

export type PlayerBoxScore = PlayerStats & {
  offensiveRebounds: number
  defensiveRebounds: number
  fieldGoals: ShootingSplit
  twoPointers: ShootingSplit
  threePointers: ShootingSplit
  freeThrows: ShootingSplit
}

export const playerBoxScoreKeys = [
  'points',
  'rebounds',
  'assists',
  'steals',
  'fieldGoals',
  'threePointers',
  'freeThrows',
  'turnovers',
  'fouls',
  'blocks',
  'offensiveRebounds',
  'defensiveRebounds',
] as const
export type PlayerBoxScoreKey = (typeof playerBoxScoreKeys)[number]

export const statKeys = [
  'points',
  'assists',
  'rebounds',
  'turnovers',
  'fouls',
  'blocks',
  'steals',
  'madeShots',
  'missedShots',
] as const
export type PlayerStatKey = (typeof statKeys)[number]

export function calculatePlayerStats(actions: GameAction[], playerId: string): PlayerStats {
  const stats: PlayerStats = {
    points: 0,
    assists: 0,
    rebounds: 0,
    turnovers: 0,
    fouls: 0,
    blocks: 0,
    steals: 0,
    madeShots: 0,
    missedShots: 0,
  }
  for (const action of actions) {
    if (action.playerId !== playerId) continue
    switch (action.type) {
      case 'score':
        stats.points += action.value
        stats.madeShots++
        break
      case 'assist':
        stats.assists++
        break
      case 'rebound':
      case 'offensive_rebound':
      case 'defensive_rebound':
        stats.rebounds++
        break
      case 'turnover':
        stats.turnovers++
        break
      case 'foul':
        stats.fouls++
        break
      case 'block':
        stats.blocks++
        break
      case 'steal':
        stats.steals++
        break
      case 'missed_shot':
        stats.missedShots++
        break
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
    const split =
      action.value === 1
        ? result.freeThrows
        : action.value === 2
          ? result.twoPointers
          : action.value === 3
            ? result.threePointers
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
  return split.attempted ? Math.round((split.made * 100) / split.attempted) : 0
}

export function effectiveFieldGoalPercentage(stats: PlayerBoxScore) {
  if (!stats.fieldGoals.attempted) return 0
  return ((stats.fieldGoals.made + stats.threePointers.made * 0.5) * 100) / stats.fieldGoals.attempted
}

export function trueShootingPercentage(stats: PlayerBoxScore) {
  const trueShootingAttempts = stats.fieldGoals.attempted + stats.freeThrows.attempted * 0.44
  if (!trueShootingAttempts) return 0
  return (stats.points * 100) / (2 * trueShootingAttempts)
}

export function matchBestBoxScoreKeys(actions: GameAction[], playerId: string, teammateIds: string[]) {
  const candidates = teammateIds.map((id) => ({ id, stats: calculatePlayerBoxScore(actions, id) }))
  const selected = candidates.find((item) => item.id === playerId)?.stats
  if (!selected) return new Set<PlayerBoxScoreKey>()
  const best = new Set<PlayerBoxScoreKey>()
  for (const key of playerBoxScoreKeys) {
    const percentage = key === 'fieldGoals' || key === 'threePointers' || key === 'freeThrows'
    const value = (item: PlayerBoxScore) =>
      percentage
        ? item[key as 'fieldGoals' | 'threePointers' | 'freeThrows'].attempted
          ? item[key as 'fieldGoals' | 'threePointers' | 'freeThrows'].made /
            item[key as 'fieldGoals' | 'threePointers' | 'freeThrows'].attempted
          : -1
        : Number(item[key as Exclude<PlayerBoxScoreKey, 'fieldGoals' | 'threePointers' | 'freeThrows'>])
    const selectedValue = value(selected)
    if (selectedValue <= 0) continue
    if (candidates.every((candidate) => selectedValue >= value(candidate.stats))) best.add(key)
  }
  return best
}

export function calculatePlayerPlusMinus(game: GameState, playerId: string) {
  if (!game.timeline?.some((event) => event.type === 'period_start')) return null
  const player = game.players.find((item) => item.id === playerId)
  if (!player) return null

  let onCourt = player.isOnCourt
  const substitutions = game.timeline
    .filter((event) => event.type === 'substitution')
    .sort((left, right) => right.createdAt - left.createdAt)
  for (const event of substitutions) {
    if (event.out.some((item) => item.id === playerId)) onCourt = true
    if (event.in.some((item) => item.id === playerId)) onCourt = false
  }

  const events = [
    ...game.actions.filter((action) => action.type === 'score').map((action) => ({ type: 'score' as const, action })),
    ...game.timeline
      .filter((event) => event.type === 'substitution')
      .map((event) => ({ type: 'substitution' as const, event })),
  ].sort((left, right) => {
    const leftTime = left.type === 'score' ? left.action.createdAt : left.event.createdAt
    const rightTime = right.type === 'score' ? right.action.createdAt : right.event.createdAt
    return leftTime - rightTime || (left.type === 'substitution' ? -1 : 1)
  })

  let plusMinus = 0
  for (const entry of events) {
    if (entry.type === 'substitution') {
      if (entry.event.out.some((item) => item.id === playerId)) onCourt = false
      if (entry.event.in.some((item) => item.id === playerId)) onCourt = true
      continue
    }
    if (!onCourt) continue
    plusMinus += entry.action.teamId === player.teamId ? entry.action.value : -entry.action.value
  }
  return plusMinus
}

export function sumPlayerBoxScores(items: PlayerBoxScore[]) {
  const total: PlayerBoxScore = {
    ...calculatePlayerBoxScore([], ''),
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    fieldGoals: { made: 0, attempted: 0 },
    twoPointers: { made: 0, attempted: 0 },
    threePointers: { made: 0, attempted: 0 },
    freeThrows: { made: 0, attempted: 0 },
  }
  for (const item of items) {
    for (const key of statKeys) total[key] += item[key]
    total.offensiveRebounds += item.offensiveRebounds
    total.defensiveRebounds += item.defensiveRebounds
    for (const key of ['fieldGoals', 'twoPointers', 'threePointers', 'freeThrows'] as const) {
      total[key].made += item[key].made
      total[key].attempted += item[key].attempted
    }
  }
  return total
}

export function matchPlayerId(match: Pick<StatisticsMatch, 'links'>, localId: string, roster: StatisticsPlayer[]) {
  const explicit = match.links[localId]
  if (explicit) return explicit
  return (
    roster.find((player) => localId === `home-${player.id}` && !Object.values(match.links).includes(player.id))?.id ??
    null
  )
}

export function playerMatchStats(match: StatisticsMatch, playerId: string, roster: StatisticsPlayer[]) {
  const localPlayer = match.game.players.find(
    (player) => player.teamId === match.game.teams[0].id && matchPlayerId(match, player.id, roster) === playerId,
  )
  return localPlayer
    ? calculatePlayerStats(
        match.game.actions.filter((action) => action.teamId === match.game.teams[0].id),
        localPlayer.id,
      )
    : null
}

export function sumPlayerStats(items: PlayerStats[]) {
  const total = calculatePlayerStats([], '')
  for (const item of items) for (const key of statKeys) total[key] += item[key]
  return total
}
