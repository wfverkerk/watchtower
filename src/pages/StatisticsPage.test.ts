// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import { createInitialGameState } from '../domain/game'
import StatisticsPage from './StatisticsPage.vue'
import { useFavoriteTeams } from '../composables/useFavoriteTeams'
import { useOpponentTeams } from '../composables/useOpponentTeams'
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
const historyApi = vi.hoisted(() => ({
  listMatchSessions: vi.fn(),
  loadSchedule: vi.fn(),
  setLiveMatchTracker: vi.fn(),
}))
const teamImageApi = vi.hoisted(() => ({ createTeamStatisticsPng: vi.fn() }))
vi.mock('../services/statistics', () => api)
vi.mock('../services/serverScenario', () => ({
  activeServerScenario: vi.fn(() => null),
  loadServerScenario: vi.fn(() => null),
}))
vi.mock('../services/sharedMatch', () => ({
  listMatchSessions: historyApi.listMatchSessions,
  setLiveMatchTracker: historyApi.setLiveMatchTracker,
}))
vi.mock('../services/zoebasSchedule', () => ({ loadSchedule: historyApi.loadSchedule }))
vi.mock('../services/teamStatisticsImage', () => teamImageApi)

let app: App | undefined
beforeEach(() => {
  vi.resetAllMocks()
  useOpponentTeams().teams.value = []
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
  historyApi.listMatchSessions.mockResolvedValue([])
  historyApi.loadSchedule.mockResolvedValue([])
  teamImageApi.createTeamStatisticsPng.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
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
  it('only collapses result days while all teams are selected', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    useTeamScope().selectScope('all')
    historyApi.loadSchedule.mockResolvedValue([
      {
        id: 'result',
        kind: 'result',
        date: yesterday,
        startTime: '18:00',
        homeTeam: 'Team',
        awayTeam: 'Opponent',
        homeScore: 60,
        awayScore: 55,
        status: 'Final',
        venue: 'Sports hall',
      },
    ])
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          configured: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.querySelector('.history-day')).not.toBeNull())
    expect(document.querySelector('.history-day')?.tagName).toBe('DETAILS')

    useTeamScope().selectScope('team:Team')
    await vi.waitFor(() => expect(document.querySelector('.history-day')?.tagName).toBe('DIV'))
  })

  it('shows no team statistics until a team is selected', async () => {
    useTeamScope().selectScope('all')
    app = createApp({ render: () => h(StatisticsPage, { matchLink: null, syncStatus: 'local' }) })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Uitslagen'))
    expect(document.body.textContent).not.toContain('Kies hierboven een team')
    expect(document.querySelector('.statistics-metrics')).toBeNull()
    expect(api.loadStatisticsRoster).not.toHaveBeenCalled()
  })

  it('loads the local dummy team while test teams are active', async () => {
    useTeamScope().selectScope('all')
    const outcomes = [
      [52, 44],
      [48, 43],
      [40, 40],
      [37, 45],
      [46, 39],
    ]
    const formDates = ['2026-12-21', '2026-12-14', '2026-12-07', '2026-12-03', '2026-11-28']
    api.loadStatisticsHistory.mockResolvedValue(
      outcomes.map(([homePoints, awayPoints], index) => {
        const game = createInitialGameState()
        game.teams[0].zoebas = true
        game.players = [{ id: 'home-one', teamId: 'home', name: '', jerseyNumber: '12', isOnCourt: false }]
        const scoringActions = (points: number, teamId: string, prefix: string) => {
          const values: number[] = []
          let remaining = points
          while (remaining) {
            const value = Math.min(3, remaining)
            values.push(value)
            remaining -= value
          }
          return values.map((value, actionIndex) => ({
            id: `${prefix}-${actionIndex}`,
            playerId: teamId === 'home' ? 'home-one' : null,
            teamId,
            type: 'score' as const,
            value,
            createdAt: actionIndex + 1,
          }))
        }
        game.actions = [
          ...scoringActions(homePoints, 'home', `home-${index}`),
          ...scoringActions(awayPoints, 'away', `away-${index}`),
        ]
        return {
          id: `form-${index}`,
          finishedAt: `${formDates[index]}T18:30:00.000Z`,
          trackerId: 'scorer',
          snapshotUpdatedAt: `${formDates[index]}T18:30:00.000Z`,
          matchDate: formDates[index],
          game,
          links: {},
          canEdit: false,
          practice: false,
        }
      }),
    )
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          testTeamsActive: true,
        }),
    })

    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Teamoverzicht'))
    expect(api.loadStatisticsRoster).toHaveBeenCalledWith('team')
    expect(api.loadStatisticsHistory).toHaveBeenCalledWith('team')
    expect(document.querySelectorAll('.schedule-game')).toHaveLength(5)
    expect(document.querySelectorAll('.schedule-open-trigger')).toHaveLength(5)
    expect(
      [...document.querySelectorAll('.report-recent-result')].map((item) => item.getAttribute('data-result')),
    ).toEqual(['win', 'win', 'draw', 'loss', 'win'])
    expect(document.querySelector('.report-recent-button')?.getAttribute('aria-label')).toBe(
      'Winst: Thuis - Uit: 52 - 44',
    )
    const tooltip = document.querySelector('.report-recent-tooltip')!
    expect(tooltip.querySelectorAll('.report-recent-team')[0]?.textContent?.trim()).toBe('Thuis')
    expect(tooltip.querySelector('.report-recent-score')?.textContent?.replace(/\s+/g, '')).toBe('52-44')
    expect(tooltip.querySelector('.report-recent-score strong')?.textContent?.trim()).toBe('52')
  })

  it('does not match another club with the same short team name', async () => {
    useTeamScope().selectScope('team:X12-1')
    historyApi.loadSchedule.mockResolvedValue([
      {
        id: 'wrong-club',
        kind: 'result',
        date: '2026-01-05',
        startTime: '19:00',
        homeClub: 'Forwodians',
        homeTeam: 'X12-1',
        awayClub: 'Zoebas',
        awayTeam: 'X12-2',
        homeScore: 68,
        awayScore: 34,
        status: 'Final',
        venue: 'De Schans',
      },
      {
        id: 'right-club',
        kind: 'result',
        date: '2026-01-04',
        startTime: '19:00',
        homeClub: 'Other club',
        homeTeam: 'X12-2',
        awayClub: 'Zoebas',
        awayTeam: 'X12-1',
        homeScore: 40,
        awayScore: 52,
        status: 'Final',
        venue: 'Sports hall',
      },
    ])
    api.loadStatisticsTeams.mockResolvedValue([{ id: 'x12-1', name: 'X12-1', isCoach: false }])
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          currentTeamId: 'x12-1',
          configured: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.querySelectorAll('.report-recent-button')).toHaveLength(1))
    expect(document.querySelector('.report-recent-button')?.getAttribute('aria-label')).toBe(
      'Winst: Other club X12-2 - Zoebas X12-1: 40 - 52',
    )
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

  it('focuses at most one player without showing extra player details', async () => {
    api.loadStatisticsRoster.mockResolvedValue([
      { id: 'one', name: null, jerseyNumber: '12', isPrivate: true },
      { id: 'two', name: 'Other player', jerseyNumber: '13', isPrivate: false },
    ])
    const detailOpen = vi.fn()
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          currentTeamId: 'team',
          onDetailOpen: detailOpen,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Teamoverzicht'))
    expect(document.body.textContent).not.toContain('Iedereen kan de statistieken van elk team bekijken.')
    expect(document.body.textContent).not.toContain('Spelerstatistieken')
    expect(document.body.textContent).toContain('FGM')
    expect(document.body.textContent).toContain('OREB')
    expect(document.querySelector('.report-stat-info')?.getAttribute('aria-label')).toContain(
      'Oefenwedstrijden tellen niet mee in de totalen.',
    )
    document.querySelector<HTMLButtonElement>('.report-stat-info')!.click()
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(
      'Oefenwedstrijden tellen niet mee in de totalen.',
    )
    document.querySelector<HTMLButtonElement>('.report-stat-info')!.click()
    const effectiveFieldGoalButton = [
      ...document.querySelectorAll<HTMLButtonElement>('.report-box-score-labels .report-column-help'),
    ].find((button) => button.textContent === 'eFG%')!
    effectiveFieldGoalButton.click()
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Effective Field Goal Percentage')
    const playerRows = [...document.querySelectorAll<HTMLTableRowElement>('tbody tr')]
    const playerRow = playerRows[0]
    const otherRow = playerRows[1]
    const playerButton = playerRow.querySelector<HTMLButtonElement>('button.report-player-select')!
    expect(playerRow.querySelectorAll('td')[20]?.textContent?.trim()).toBe('3')
    expect(document.body.textContent).toContain('#12')
    expect(document.body.textContent).not.toContain('Gedeelde spelerslijst beheren')

    playerButton.click()
    await nextTick()
    expect(playerRow.dataset.selected).toBe('true')
    expect(playerButton.getAttribute('aria-pressed')).toBe('true')

    otherRow.querySelector<HTMLButtonElement>('button.report-player-select')!.click()
    await nextTick()
    expect(document.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(1)
    expect(playerRow.dataset.selected).toBe('false')
    expect(otherRow.dataset.selected).toBe('true')

    otherRow.querySelector<HTMLButtonElement>('button.report-player-select')!.click()
    await nextTick()
    expect(document.querySelectorAll('tbody tr[data-selected="true"]')).toHaveLength(0)
    expect(document.querySelector('.completed-report')).toBeNull()
    expect(document.querySelector('.statistics-metrics')).toBeNull()
    expect(detailOpen).not.toHaveBeenCalledWith(true)

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const exportButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'Exporteer PNG',
    )!
    exportButton.click()
    await vi.waitFor(() =>
      expect(teamImageApi.createTeamStatisticsPng).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Team',
          subtitle: 'Teamoverzicht',
          rows: expect.arrayContaining([expect.objectContaining({ name: 'Speler 12', jerseyNumber: '12' })]),
        }),
      ),
    )
  })

  it('sums all official games in the team overview without adding per-player match details', async () => {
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
    const row = document.querySelector<HTMLTableRowElement>('tbody tr')!
    expect(row.querySelectorAll('td')[20]?.textContent?.trim()).toBe('4')
    expect(row.querySelector('button.report-player-select')).not.toBeNull()
    expect(document.querySelector('.statistics-metrics')).toBeNull()
  })

  it('shows the full game history below team statistics and opens available reports', async () => {
    historyApi.loadSchedule.mockResolvedValue([
      {
        id: 'test-game-newest',
        kind: 'result',
        date: '2026-01-06',
        startTime: '19:00',
        homeTeam: 'Team',
        awayTeam: 'Test opponent',
        homeScore: 10,
        awayScore: 20,
        status: 'Final',
        venue: 'Sports hall',
      },
      {
        id: 'third-latest',
        kind: 'result',
        date: '2026-01-05',
        startTime: '19:00',
        homeTeam: 'Team',
        awayTeam: 'Fifth opponent',
        homeScore: 60,
        awayScore: 50,
        status: 'Final',
        venue: 'Sports hall',
      },
      {
        id: 'second-latest',
        kind: 'result',
        date: '2026-01-04',
        startTime: '19:00',
        homeTeam: 'Team',
        awayTeam: 'Team',
        homeScore: 50,
        awayScore: 40,
        status: 'Final',
        venue: 'Sports hall',
        homeClub: 'Opponent club',
        awayClub: 'Zoebas',
      },
      {
        id: 'middle',
        kind: 'result',
        date: '2026-01-03',
        startTime: '19:00',
        awayTeam: 'Team',
        homeTeam: 'Third opponent',
        homeScore: 40,
        awayScore: 40,
        status: 'Final',
        venue: 'Sports hall',
      },
      {
        id: 'with-report',
        kind: 'result',
        date: '2026-01-02',
        startTime: '19:00',
        homeTeam: 'Team',
        awayTeam: 'Opponent',
        homeScore: 60,
        awayScore: 50,
        status: 'Final',
        venue: 'Sports hall',
      },
      {
        id: 'without-report',
        kind: 'result',
        date: '2026-01-01',
        startTime: '19:00',
        homeTeam: 'Team',
        awayTeam: 'Other opponent',
        homeScore: 48,
        awayScore: 55,
        status: 'Final',
        venue: 'Sports hall',
      },
    ])
    historyApi.listMatchSessions.mockResolvedValue([
      {
        id: 'match',
        scheduleId: 'with-report',
        startsAt: '2026-01-02T19:00:00.000Z',
        teams: [
          { id: 'home', name: 'Team', color: '#000', zoebas: true },
          { id: 'away', name: 'Opponent', color: '#fff' },
        ],
        status: 'final',
        closed: true,
        canClose: false,
        canReview: true,
      },
    ])
    const detailOpen = vi.fn()
    app = createApp({
      render: () =>
        h(StatisticsPage, {
          matchLink: null,
          syncStatus: 'local',
          currentTeamId: 'team',
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          onDetailOpen: detailOpen,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.querySelectorAll('.schedule-game')).toHaveLength(5))
    useOpponentTeams().teams.value = [
      {
        id: 'opponent-club',
        name: 'Opponent club',
        prettyName: 'Pretty opponent',
        logoFile: null,
      },
    ]
    await nextTick()
    expect(
      [...document.querySelectorAll('.report-recent-result')].map((item) => item.getAttribute('data-result')),
    ).toEqual(['win', 'loss', 'draw', 'win', 'loss'])
    expect(document.querySelectorAll('.report-recent-button')[1]?.getAttribute('aria-label')).toBe(
      'Verlies: Pretty opponent Team - Zoebas Team: 50 - 40',
    )
    const secondTooltip = document.querySelectorAll('.report-recent-tooltip')[1]!
    expect(secondTooltip.querySelector('.report-recent-team strong')?.textContent?.trim()).toBe('Pretty opponent')
    expect(secondTooltip.querySelector('.report-recent-team > span')?.textContent?.trim()).toBe('Team')
    const rows = [...document.querySelectorAll('.schedule-game')]
    expect(document.querySelectorAll('.schedule-open-trigger')).toHaveLength(1)
    expect(rows[1].textContent).toContain('Geen statistieken')

    const allResults = document.querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(allResults.textContent).toContain('Alle resultaten')
    expect(allResults.getAttribute('aria-checked')).toBe('true')
    allResults.click()
    await nextTick()
    expect(allResults.getAttribute('aria-checked')).toBe('false')
    expect(document.querySelectorAll('.schedule-game')).toHaveLength(1)
    expect(
      [...document.querySelectorAll('.schedule-game')].some((game) => game.textContent?.includes('Other opponent')),
    ).toBe(false)

    allResults.click()
    await nextTick()
    expect(allResults.getAttribute('aria-checked')).toBe('true')
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Boxscore'))
    expect(detailOpen).toHaveBeenLastCalledWith(true)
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
    expect(row.querySelectorAll('td')[20]?.textContent?.trim()).toBe('2')
    expect(row.querySelector('button.report-player-select')).not.toBeNull()
    expect(document.body.textContent).not.toContain('Totaal · 1 wedstrijden')
  })
})
