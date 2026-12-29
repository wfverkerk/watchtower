import { describe, expect, it } from 'vitest'
import {
  calculatePlayerBoxScore,
  calculatePlayerPlusMinus,
  calculatePlayerStats,
  effectiveFieldGoalPercentage,
  matchBestBoxScoreKeys,
  matchPlayerId,
  shotPercentage,
  shootingBenchmarkLevel,
  sumPlayerStats,
  trueShootingPercentage,
} from './statistics'
import { createInitialGameState, type GameAction } from './game'
import type { StatisticsPlayer } from '../services/statistics'

describe('player statistics', () => {
  it('classifies the 50/40/90 shooting benchmarks at every boundary', () => {
    expect([29.9, 30, 40, 50].map((value) => shootingBenchmarkLevel(value, 'twoPoint'))).toEqual([
      'danger',
      'warning',
      'success',
      'gold',
    ])
    expect([19.9, 20, 30, 40].map((value) => shootingBenchmarkLevel(value, 'threePoint'))).toEqual([
      'danger',
      'warning',
      'success',
      'gold',
    ])
    expect([59.9, 60, 70, 90].map((value) => shootingBenchmarkLevel(value, 'freeThrow'))).toEqual([
      'danger',
      'warning',
      'success',
      'gold',
    ])
  })

  it('counts points, all rebound types and shot outcomes without counting other players', () => {
    const action = (type: GameAction['type'], value = 1, playerId = 'a'): GameAction => ({
      id: crypto.randomUUID(),
      teamId: 'home',
      playerId,
      type,
      value,
      createdAt: 1,
    })
    const stats = calculatePlayerStats(
      [
        action('score', 3),
        action('score', 1),
        action('missed_shot', 2),
        action('rebound'),
        action('offensive_rebound'),
        action('defensive_rebound'),
        action('assist'),
        action('score', 2, 'b'),
      ],
      'a',
    )
    expect(stats).toMatchObject({ points: 4, rebounds: 3, assists: 1, madeShots: 2, missedShots: 1 })
    expect(sumPlayerStats([stats, stats]).points).toBe(8)
  })

  it('uses stable player IDs or explicit links, never names or jersey numbers', () => {
    const roster: StatisticsPlayer[] = [
      { id: 'one', name: 'Sam', jerseyNumber: '4', isPrivate: false },
      { id: 'two', name: 'Sam', jerseyNumber: '4', isPrivate: false },
    ]
    const match = { links: { old: 'one' } }
    expect(matchPlayerId(match, 'old', roster)).toBe('one')
    expect(matchPlayerId(match, 'home-one', roster)).toBeNull()
    expect(matchPlayerId(match, 'home-two', roster)).toBe('two')
    expect(matchPlayerId(match, 'Sam', roster)).toBeNull()
  })

  it('builds shooting splits for a box score', () => {
    const action = (type: GameAction['type'], value: number): GameAction => ({
      id: crypto.randomUUID(),
      teamId: 'home',
      playerId: 'a',
      type,
      value,
      createdAt: 1,
    })
    const stats = calculatePlayerBoxScore(
      [
        action('score', 1),
        action('missed_shot', 1),
        action('score', 2),
        action('missed_shot', 2),
        action('score', 3),
        action('offensive_rebound', 1),
        action('defensive_rebound', 1),
      ],
      'a',
    )

    expect(stats.fieldGoals).toEqual({ made: 2, attempted: 3 })
    expect(stats.twoPointers).toEqual({ made: 1, attempted: 2 })
    expect(stats.threePointers).toEqual({ made: 1, attempted: 1 })
    expect(stats.freeThrows).toEqual({ made: 1, attempted: 2 })
    expect(shotPercentage(stats.fieldGoals)).toBe(67)
    expect(stats.offensiveRebounds).toBe(1)
    expect(stats.defensiveRebounds).toBe(1)
    expect(effectiveFieldGoalPercentage(stats)).toBeCloseTo(83.3333)
    expect(trueShootingPercentage(stats)).toBeCloseTo(77.3196)
    expect(effectiveFieldGoalPercentage(calculatePlayerBoxScore([], 'a'))).toBe(0)
    expect(trueShootingPercentage(calculatePlayerBoxScore([], 'a'))).toBe(0)
  })

  it('marks match leaders by totals and shooting percentage', () => {
    const action = (id: string, playerId: string, type: GameAction['type'], value: number): GameAction => ({
      id,
      teamId: 'home',
      playerId,
      type,
      value,
      createdAt: 1,
    })
    const best = matchBestBoxScoreKeys(
      [
        action('a1', 'a', 'score', 3),
        action('a2', 'a', 'score', 2),
        action('a3', 'a', 'missed_shot', 2),
        action('b1', 'b', 'score', 2),
      ],
      'a',
      ['a', 'b'],
    )

    expect(best.has('points')).toBe(true)
    expect(best.has('fieldGoals')).toBe(false)
    expect(best.has('threePointers')).toBe(true)
    expect(best.has('fouls')).toBe(false)
  })

  it('calculates plus/minus from the on-court timeline and reports missing lineup data', () => {
    const game = createInitialGameState()
    game.players = game.players.slice(0, 2).map((player) => ({ ...player, isOnCourt: true }))
    game.timeline = [
      { id: 'start', type: 'period_start', period: 1, createdAt: 0 },
      {
        id: 'sub',
        type: 'substitution',
        period: 1,
        createdAt: 20,
        out: [{ id: 'home-1', name: 'Speler 1', jerseyNumber: '1' }],
        in: [],
      },
    ]
    game.actions = [
      { id: 'one', teamId: 'home', playerId: 'home-1', type: 'score', value: 2, createdAt: 10 },
      { id: 'two', teamId: 'away', playerId: null, type: 'score', value: 3, createdAt: 15 },
      { id: 'three', teamId: 'home', playerId: 'home-2', type: 'score', value: 2, createdAt: 30 },
    ]

    expect(calculatePlayerPlusMinus(game, 'home-1')).toBe(-1)
    delete game.timeline
    expect(calculatePlayerPlusMinus(game, 'home-1')).toBeNull()
  })
})
