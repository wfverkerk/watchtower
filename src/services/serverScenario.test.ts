import { beforeEach, describe, expect, it } from 'vitest'
import type { GameAction } from '../domain/game'
import {
  calculatePlayerBoxScore,
  effectiveFieldGoalPercentage,
  shootingBenchmarkLevel,
  sumPlayerBoxScores,
  trueShootingPercentage,
} from '../domain/statistics'
import { loadServerScenario, scenarioRpc, serverScenarioNames } from './serverScenario'

beforeEach(() => {
  loadServerScenario('empty')
})

describe('server scenarios', () => {
  it.each(serverScenarioNames)('creates a valid %s troubleshooting fixture', (name) => {
    const scenario = loadServerScenario(name)!
    expect(scenario.schedule.every((game) => game.homeClub && game.awayClub)).toBe(true)
    expect(scenario.sessions).toHaveLength(name === 'empty' ? 0 : 1)
    expect(scenario.game.teams).toHaveLength(2)
  })

  it('simulates an active game without a scorer and allows taking over', async () => {
    loadServerScenario('no-scorer')
    expect((await scenarioRpc('match_scorers')) as { scorerId: string | null }).toMatchObject({ scorerId: null })
    await scenarioRpc('transfer_match_scorer')
    expect((await scenarioRpc('match_scorers')) as { scorerId: string }).toMatchObject({ scorerId: 'scenario-user' })
  })

  it('simulates the current empty-roster server response', async () => {
    const scenario = loadServerScenario('empty-roster')!
    expect(scenario.game.players).toEqual([])
    const response = (await scenarioRpc('join_match_session', { p_match_id: 'scenario-match' })) as {
      game_data: { players: unknown[]; teams: { club?: string }[] }
    }
    expect(response.game_data.players).toEqual([])
    expect(response.game_data.teams.map((team) => team.club)).toEqual(["Cady '73", 'Zoebas'])
  })

  it.each(['foys-live-inactive', 'foys-in-progress', 'foys-unknown-status'] as const)(
    'keeps %s active regardless of the FOYS status',
    (name) => {
      const scenario = loadServerScenario(name)!
      expect(scenario.sessions[0].status).toBe('live')
      expect(scenario.schedule[0].startTime).toMatch(/^\d{2}:\d{2}$/)
    },
  )

  it('marks a manually closed session as closed', () => {
    const scenario = loadServerScenario('manually-closed')!
    expect(scenario.sessions[0]).toMatchObject({ status: 'closed', closed: true })
  })

  it('provides a completed match with shots for the report and PNG flow', async () => {
    const scenario = loadServerScenario('completed-report')!
    expect(scenario.schedule[0]).toMatchObject({ status: 'Final', homeScore: 18, awayScore: 16 })
    expect(scenario.sessions[0]).toMatchObject({ status: 'final', closed: true, canClose: false })
    expect(scenario.game.actions.filter((action) => action.shotLocation)).toHaveLength(19)

    const report = (await scenarioRpc('completed_match_report')) as {
      snapshot: { players: unknown[]; actions: { shotLocation?: unknown }[] }
    }
    expect(report.snapshot.players.length).toBe(8)
    expect(report.snapshot.actions.filter((action) => action.shotLocation)).toHaveLength(19)
  })

  it('provides a local-only team with five consistent official games', async () => {
    loadServerScenario('public-statistics')
    const teams = (await scenarioRpc('statistics_my_teams')) as { id: string; name: string }[]
    const roster = (await scenarioRpc('statistics_roster', { p_team_id: 'local-demo-team' })) as {
      id: string
      name: string | null
      jerseyNumber: string
      isPrivate: boolean
    }[]
    const history = (await scenarioRpc('statistics_history', { p_team_id: 'local-demo-team' })) as {
      practice: boolean
      snapshot: {
        players: unknown[]
        actions: GameAction[]
      }
      canEdit: boolean
    }[]

    expect(teams).toEqual([{ id: 'local-demo-team', name: 'Zoebas X14-1 (lokaal)', isCoach: false }])
    expect(loadServerScenario('public-statistics')?.game.catalogTeamId).toBe('local-demo-team')
    expect(await scenarioRpc('user_defaults')).toEqual({ expertMode: false })
    expect(roster.map(({ name, jerseyNumber }) => [name, jerseyNumber])).toEqual([
      ['Michael', '23'],
      ['LeBron', '6'],
      ['Kareem', '33'],
      ['Bill', '10'],
      ['Magic', '32'],
      ['Wilt', '13'],
      ['Larry', '31'],
      ['Tim', '21'],
      ['Shaquille', '34'],
      ['Kobe', '24'],
      ['Hakeem', '11'],
      ['Stephen', '30'],
    ])
    expect(roster.every((player) => !player.isPrivate)).toBe(true)
    expect(history).toHaveLength(5)
    expect(history.filter((match) => match.practice)).toHaveLength(0)
    expect(history.every((match) => !match.canEdit && match.snapshot.players.length === 12)).toBe(true)
    expect(history.every((match) => match.snapshot.actions.length > 10)).toBe(true)
    const shots = history.flatMap((match) =>
      match.snapshot.actions.filter(
        (action) => (action.type === 'score' || action.type === 'missed_shot') && action.value > 1,
      ),
    )
    expect(shots.length).toBeGreaterThan(0)
    expect(shots.every((shot) => shot.shotLocation)).toBe(true)
    expect(history.some((match) => match.snapshot.actions.some((action) => action.value === 3))).toBe(true)
    expect(
      history.map((match) =>
        match.snapshot.actions
          .filter((action) => action.type === 'score')
          .reduce(
            (score, action) => {
              score[action.teamId === 'home' ? 0 : 1] += action.value
              return score
            },
            [0, 0] as [number, number],
          ),
      ),
    ).toEqual([
      [52, 44],
      [48, 43],
      [40, 40],
      [37, 45],
      [46, 39],
    ])

    const playerScores = roster.map((player) =>
      sumPlayerBoxScores(history.map((match) => calculatePlayerBoxScore(match.snapshot.actions, `home-${player.id}`))),
    )
    expect(playerScores.every((stats) => effectiveFieldGoalPercentage(stats) <= 100)).toBe(true)
    expect(playerScores.every((stats) => trueShootingPercentage(stats) <= 100)).toBe(true)
    expect(
      new Set(
        playerScores.map((stats) =>
          shootingBenchmarkLevel((stats.twoPointers.made * 100) / stats.twoPointers.attempted, 'twoPoint'),
        ),
      ),
    ).toEqual(new Set(['danger', 'warning', 'success', 'gold']))
    expect(
      new Set(
        playerScores.map((stats) =>
          shootingBenchmarkLevel(
            stats.threePointers.attempted ? (stats.threePointers.made * 100) / stats.threePointers.attempted : 0,
            'threePoint',
          ),
        ),
      ),
    ).toEqual(new Set(['danger', 'warning', 'success', 'gold']))
    expect(
      new Set(
        playerScores.map((stats) =>
          shootingBenchmarkLevel((stats.freeThrows.made * 100) / stats.freeThrows.attempted, 'freeThrow'),
        ),
      ),
    ).toEqual(new Set(['danger', 'warning', 'success', 'gold']))
  })

  it('keeps a session active when FOYS becomes final until Watchtower closes it', () => {
    const scenario = loadServerScenario('foys-final')!
    expect(scenario.sessions[0]).toMatchObject({ status: 'live', closed: false })
  })
})
