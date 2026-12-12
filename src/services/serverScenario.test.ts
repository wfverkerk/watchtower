import { beforeEach, describe, expect, it } from 'vitest'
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
    const response = await scenarioRpc('join_match_session', { p_match_id: 'scenario-match' }) as {
      game_data: { players: unknown[]; teams: { club?: string }[] }
    }
    expect(response.game_data.players).toEqual([])
    expect(response.game_data.teams.map((team) => team.club)).toEqual(['Cady \'73', 'Zoebas'])
  })

  it.each(['foys-live-inactive', 'foys-in-progress', 'foys-unknown-status'] as const)(
    'keeps %s loggable after inactivity',
    (name) => {
      const scenario = loadServerScenario(name)!
      expect(scenario.sessions[0].status).toBe('live')
      expect(scenario.schedule[0].startTime).toMatch(/^\d{2}:\d{2}$/)
    },
  )

  it.each(['foys-final', 'manually-closed'] as const)('marks %s as closed', (name) => {
    const scenario = loadServerScenario(name)!
    expect(scenario.sessions[0]).toMatchObject({ status: 'closed', closed: true })
  })

  it('offers participation exactly 15 minutes before the start', () => {
    const scenario = loadServerScenario('starts-in-15-minutes')!
    expect(Date.parse(scenario.sessions[0].startsAt) - Date.now()).toBeLessThanOrEqual(15 * 60_000)
    expect(scenario.schedule[0].status).toBe('')
  })
})
