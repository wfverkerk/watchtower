// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import { createInitialGameState } from '../domain/game'
import StatisticsPage from './StatisticsPage.vue'
import { useFavoriteTeams } from '../composables/useFavoriteTeams'
import { useTeamScope } from '../composables/useTeamScope'

const api = vi.hoisted(() => ({
  loadStatisticsTeams: vi.fn(),
  loadStatisticsRoster: vi.fn(),
  loadStatisticsHistory: vi.fn(),
  loadMatchScorers: vi.fn(),
  loadCompletedMatchReport: vi.fn(),
  finishStatisticsMatch: vi.fn(),
  linkStatisticsPlayer: vi.fn(),
  selectOfficialScorer: vi.fn(),
}))
vi.mock('../services/statistics', () => api)
vi.mock('../services/serverScenario', () => ({ activeServerScenario: vi.fn(() => null) }))

let app: App | undefined
beforeEach(() => {
  vi.resetAllMocks()
  useFavoriteTeams().setFavorites(['Team'])
  useTeamScope().selectScope('team:Team')
  api.loadStatisticsTeams.mockResolvedValue([{ id: 'team', name: 'Team', isCoach: false }])
  api.loadStatisticsRoster.mockResolvedValue([{ id: 'one', name: null, jerseyNumber: '12', isPrivate: true }])
  const game = createInitialGameState()
  game.players = [{ id: 'home-one', teamId: 'home', name: '', jerseyNumber: '12', isOnCourt: false }]
  game.actions = [{ id: 'action', playerId: 'home-one', teamId: 'home', type: 'score', value: 3, createdAt: 1 }]
  api.loadStatisticsHistory.mockResolvedValue([
    {
      id: 'match',
      finishedAt: '2026-01-01T10:00:00Z',
      trackerId: 'scorer',
      snapshotUpdatedAt: '2026-01-01T10:00:00Z',
      matchDate: '2026-01-01',
      game,
      links: {},
      canEdit: true,
    },
  ])
  api.loadCompletedMatchReport.mockResolvedValue({
    id: 'match',
    finishedAt: '2026-01-01T10:00:00Z',
    game,
  })
  api.loadMatchScorers.mockResolvedValue({
    finishedAt: null,
    officialTrackerId: null,
    scorers: [{ id: 'scorer', name: 'Scorer', updatedAt: '2026-01-01T10:00:00Z' }],
  })
})
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useFavoriteTeams().setFavorites([])
  useTeamScope().selectScope('all')
})

describe('statistics page', () => {
  it('requires a team selection before showing statistics', async () => {
    useTeamScope().selectScope('all')
    app = createApp({ render: () => h(StatisticsPage, { matchLink: null, syncStatus: 'local' }) })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Kies hierboven een team'))
    expect(document.querySelector('.statistics-metrics')).toBeNull()
    expect(api.loadStatisticsRoster).not.toHaveBeenCalled()
  })

  it('loads history and rosters for all favorite teams', async () => {
    useFavoriteTeams().setFavorites(['Team A', 'Team B'])
    useTeamScope().selectScope('mine')
    api.loadStatisticsTeams.mockResolvedValue([
      { id: 'team-a', name: 'Team A', isCoach: false },
      { id: 'team-b', name: 'Team B', isCoach: false },
    ])
    api.loadStatisticsRoster.mockImplementation(async (teamId: string) => [
      { id: `${teamId}-player`, name: teamId, jerseyNumber: teamId === 'team-a' ? '1' : '2', isPrivate: true },
    ])
    api.loadStatisticsHistory.mockImplementation(async (teamId: string) => {
      const game = createInitialGameState()
      game.teams[0].name = teamId === 'team-a' ? 'Team A' : 'Team B'
      game.players = [{ id: `${teamId}-player`, teamId: 'home', name: '', jerseyNumber: '1', isOnCourt: false }]
      game.actions = [
        { id: `${teamId}-action`, playerId: `${teamId}-player`, teamId: 'home', type: 'score', value: 2, createdAt: 1 },
      ]
      return [
        {
          id: `${teamId}-match`,
          finishedAt: '2026-01-01T10:00:00Z',
          trackerId: 'scorer',
          snapshotUpdatedAt: '2026-01-01T10:00:00Z',
          matchDate: '2026-01-01',
          game,
          links: {},
          canEdit: true,
          practice: false,
        },
      ]
    })

    app = createApp({ render: () => h(StatisticsPage, { matchLink: null, syncStatus: 'local' }) })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(api.loadStatisticsHistory).toHaveBeenCalledTimes(2))
    expect(api.loadStatisticsRoster).toHaveBeenCalledWith('team-a')
    expect(api.loadStatisticsRoster).toHaveBeenCalledWith('team-b')
    expect(document.body.textContent).toContain('team-a')
    expect(document.body.textContent).toContain('team-b')
    expect(document.querySelectorAll('select[aria-label^="Koppel speler"]')).toHaveLength(2)
  })

  it('shows a private player by jersey and calculates game totals and trends', async () => {
    const backRequest = ref(0)
    const detailOpen = vi.fn()
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          currentTeamId: 'team',
          backRequest: backRequest.value,
          onDetailOpen: detailOpen,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Teamoverzicht'))
    expect(document.body.textContent).toContain('Iedereen kan de statistieken van elk team bekijken.')
    expect(document.body.textContent).toContain('FGM')
    expect(document.body.textContent).toContain('OREB')
    const playerButton = document.querySelector<HTMLButtonElement>('.report-player-select')!
    playerButton.click()
    await nextTick()
    expect(document.body.textContent?.replace(/\s+/g, ' ')).toContain('#12 · Totaal · 1 wedstrijden')
    expect(document.querySelector('.statistics-metrics strong')?.textContent).toBe('3')
    expect(document.body.textContent).toContain('#12')
    expect(document.body.textContent).not.toContain('Gedeelde spelerslijst beheren')

    document.querySelector<HTMLButtonElement>('article button')!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Boxscore'))
    expect(document.querySelector('.report-player-card h2')?.textContent).toBe('Speler 12')
    expect(detailOpen).toHaveBeenLastCalledWith(true)
    backRequest.value += 1
    await nextTick()
    expect(document.querySelector('.completed-report')).toBeNull()
    expect(detailOpen).toHaveBeenLastCalledWith(false)
  })

  it('shows statistics for each match after selecting a player', async () => {
    const game = createInitialGameState()
    game.players = [{ id: 'home-one', teamId: 'home', name: '', jerseyNumber: '12', isOnCourt: false }]
    game.actions = [{ id: 'action', playerId: 'home-one', teamId: 'home', type: 'score', value: 2, createdAt: 1 }]
    const base = {
      finishedAt: '2026-01-03T10:00:00Z',
      trackerId: 'scorer',
      snapshotUpdatedAt: '2026-01-03T10:00:00Z',
      game,
      links: {},
      canEdit: true,
    }
    api.loadStatisticsHistory.mockResolvedValue([
      { ...base, id: 'old', matchDate: '2026-01-01' },
      { ...base, id: 'new', matchDate: '2026-01-02' },
    ])
    app = createApp({
      render: () => h(StatisticsPage, { matchLink: null, syncStatus: 'local', currentTeamId: 'team' }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Teamoverzicht'))
    const playerButton = document.querySelector<HTMLButtonElement>('.report-player-select')!
    playerButton.click()
    await nextTick()
    const perMatch = [...document.querySelectorAll('article')].map((item) => item.textContent)
    expect(perMatch.slice(0, 2).join(' ')).toContain('2026-01-01')
    expect(perMatch.slice(0, 2).join(' ')).toContain('2026-01-02')
  })

  it('requires synchronization before finishing and submits the selected scorer', async () => {
    const finished = vi.fn()
    const status = ref('offline')
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: { matchId: 'match', trackerId: 'scorer', displayName: 'Scorer' },
          syncStatus: status.value,
          currentTeamId: 'team',
          onFinished: finished,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Wedstrijd afsluiten'))
    const button = [...document.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('Wedstrijd afsluiten'),
    )!
    expect(button.disabled).toBe(true)
    status.value = 'synced'
    await nextTick()
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    button.click()
    await vi.waitFor(() => expect(api.finishStatisticsMatch).toHaveBeenCalledWith('match', 'team', 'scorer'))
  })

  it('leaves practice games out of the totals until they are included', async () => {
    const game = createInitialGameState()
    game.players = [{ id: 'home-one', teamId: 'home', name: '', jerseyNumber: '12', isOnCourt: false }]
    game.actions = [{ id: 'action', playerId: 'home-one', teamId: 'home', type: 'score', value: 2, createdAt: 1 }]
    const base = {
      finishedAt: '2026-01-03T10:00:00Z',
      trackerId: 'scorer',
      snapshotUpdatedAt: '2026-01-03T10:00:00Z',
      game,
      links: {},
      canEdit: true,
    }
    api.loadStatisticsHistory.mockResolvedValue(
      [
        { ...base, id: 'official', matchDate: '2026-01-01', practice: false },
        {
          ...base,
          id: 'practice',
          matchDate: '2026-01-02',
          practice: true,
          game: { ...game, teams: [game.teams[0], { ...game.teams[1], name: 'M16-1', club: 'Vrienden' }] },
        },
      ].map((match) => ({ ...match, canEdit: false })),
    )
    app = createApp({
      render: () => h(StatisticsPage, { matchLink: null, syncStatus: 'local', currentTeamId: 'team' }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Teamoverzicht'))
    const row = document.querySelector('tbody tr')!
    expect(row.querySelectorAll('td')[17]?.textContent?.trim()).toBe('2')
    expect(document.body.textContent).toContain('1 wedstrijden')
    const playerButton = row.querySelector('button')!
    playerButton.click()
    await nextTick()
    expect(document.body.textContent).toContain('Totaal · 1 wedstrijden')
    expect(document.body.textContent).toContain('2026-01-01 ·')
    expect(document.body.textContent).not.toContain('2026-01-02 ·')
  })
})
