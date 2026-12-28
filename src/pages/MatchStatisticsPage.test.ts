// @vitest-environment happy-dom
import { createApp, h, type App } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import MatchStatisticsPage from './MatchStatisticsPage.vue'
import { loadCompletedMatchReport } from '../services/statistics'
import { createPlayerReportPngs } from '../services/playerReportImage'

vi.mock('../services/statistics', () => ({ loadCompletedMatchReport: vi.fn() }))
vi.mock('../services/playerReportImage', () => ({ createPlayerReportPngs: vi.fn() }))

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('shows a completed match box score and returns to history', async () => {
  vi.mocked(createPlayerReportPngs).mockResolvedValue([
    new Blob(['png'], { type: 'image/png' }),
    new Blob(['png'], { type: 'image/png' }),
  ])
  vi.mocked(loadCompletedMatchReport).mockResolvedValue({
    id: 'watchtower-match',
    finishedAt: '2026-11-10T20:00:00.000Z',
    game: {
      teams: [
        { id: 'home', name: 'Team A', color: '#000', zoebas: true },
        { id: 'away', name: 'Team B', color: '#fff' },
      ],
      players: [
        { id: 'home-7', teamId: 'home', name: 'Sari', jerseyNumber: '7', isOnCourt: false },
        { id: 'home-8', teamId: 'home', name: 'Noor', jerseyNumber: '8', isOnCourt: false },
        { id: 'away-10', teamId: 'away', name: 'Morris', jerseyNumber: '10', isOnCourt: false },
      ],
      actions: [
        {
          id: 's1',
          teamId: 'home',
          playerId: 'home-7',
          type: 'score',
          value: 3,
          createdAt: 1,
          shotLocation: { area: 'opponent', x: 20, y: 70 },
        },
        { id: 's2', teamId: 'away', playerId: 'away-10', type: 'score', value: 2, createdAt: 2 },
        {
          id: 'm1',
          teamId: 'home',
          playerId: 'home-7',
          type: 'missed_shot',
          value: 2,
          createdAt: 3,
          shotLocation: { area: 'opponent', x: 50, y: 40 },
        },
      ],
      gameStarted: true,
      matchInfo: { id: 'schedule-match', date: '2026-11-10', startTime: '18:00', venue: 'Sporthal' },
    },
  })
  app = createApp({
    render: () =>
      h(MatchStatisticsPage, {
        game: {
          id: 'schedule-match',
          kind: 'result',
          date: '2026-11-10',
          startTime: '18:00',
          homeTeam: 'Team A',
          awayTeam: 'Team B',
          homeScore: 60,
          awayScore: 55,
          status: 'Final',
          venue: 'Sporthal',
          homeLogoUrl: 'data:image/svg+xml,<svg/>',
          awayLogoUrl: 'data:image/svg+xml,<svg/>',
        },
        session: {
          id: 'watchtower-match',
          scheduleId: 'schedule-match',
          startsAt: '2026-11-10T17:00:00.000Z',
          teams: [
            { id: 'home', name: 'Team A', color: '#000' },
            { id: 'away', name: 'Team B', color: '#fff' },
          ],
          status: 'final',
          closed: true,
          canClose: false,
          canReview: false,
        },
      }),
  })
  app.mount(document.body.appendChild(document.createElement('div')))

  await vi.waitFor(() => expect(document.body.textContent).toContain('Boxscore'))
  expect(document.querySelector('.statistics-page')?.getAttribute('data-match-id')).toBe('watchtower-match')
  expect(document.body.textContent).toContain('Team A – Team B')
  expect(document.querySelectorAll('.report-player-result img')).toHaveLength(2)
  expect(document.body.textContent).toContain('Schotlocaties')
  const boxScoreHeaders = [...document.querySelectorAll('.report-box-score thead th')].map((header) =>
    header.textContent?.replace(/\s+/g, ' ').trim(),
  )
  expect(boxScoreHeaders).toEqual([
    'Speler',
    'FGM',
    'FGA',
    'FG%',
    '2P%',
    '3PM',
    '3PA',
    '3P%',
    'eFG%',
    'FTM',
    'FTA',
    'FT%',
    'TS%',
    'OREB',
    'DREB',
    'REB',
    'AST',
    'STL',
    'BLK',
    'TO',
    'PF',
    'PTS',
    '+/-',
  ])
  const fieldGoalsMade = [...document.querySelectorAll<HTMLButtonElement>('.report-column-help')].find(
    (button) => button.textContent?.trim() === 'FGM',
  )!
  fieldGoalsMade.click()
  await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Field Goals Made'))
  expect(document.querySelector<HTMLButtonElement>('.report-stat-info')?.getAttribute('aria-label')).toContain(
    'betrouwbaarheid van alle statistieken',
  )
  expect(document.querySelector('.report-box-score tbody td:last-child')?.textContent?.trim()).toBe('—')
  const viewport = document.querySelector<HTMLElement>('.report-table-wrap')!
  Object.defineProperties(viewport, {
    clientWidth: { configurable: true, value: 200 },
    scrollWidth: { configurable: true, value: 1200 },
    scrollLeft: { configurable: true, writable: true, value: 0 },
  })
  viewport.dispatchEvent(new Event('scroll'))
  expect(viewport.classList).toContain('can-scroll-right')
  viewport.scrollLeft = 1000
  viewport.dispatchEvent(new Event('scroll'))
  expect(viewport.classList).not.toContain('can-scroll-right')
  expect(viewport.classList).toContain('is-scrolled-right')
  expect(document.querySelectorAll('.report-player-stats > div')).toHaveLength(14)
  expect(document.querySelector('.report-player-stats')?.textContent).toContain('Veldschoten')
  expect(document.querySelector('.report-player-stats')?.textContent).toContain('Turnovers')
  expect(document.querySelector('.report-player-stats')?.textContent).toContain('eFG%')
  expect(document.querySelector('.report-player-stats')?.textContent).toContain('TS%')
  const fieldGoals = [...document.querySelectorAll('.report-player-stats > div')].find((card) =>
    card.textContent?.includes('Veldschoten'),
  )!
  expect(fieldGoals.querySelector('strong b')?.textContent).toBe('1')
  expect(fieldGoals.querySelector('strong i')?.textContent).toBe(' / 2')
  const statLabels = [...document.querySelectorAll('.report-player-stats > div > span')].map(
    (label) => label.textContent,
  )
  expect(statLabels.slice(3, 7)).toEqual(['Turnovers', 'Vrije worpen', 'Veldschoten', '3-punters'])
  expect(document.querySelector('.report-player-stats [data-best="true"]')?.textContent).toContain('Game high')
  expect(document.querySelector('.report-player-result')?.textContent).toContain('Sporthal')
  expect(document.querySelectorAll('.shot-chart-made')).toHaveLength(1)
  expect(document.querySelectorAll('.shot-chart-missed')).toHaveLength(1)
  const downloads: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download)
  })
  const playerRows = document.querySelectorAll<HTMLTableRowElement>('.report-box-score tbody tr')
  playerRows[1].querySelector<HTMLTableCellElement>('td')!.click()
  await vi.waitFor(() => expect(document.querySelector('.report-player-card h2')?.textContent).toBe('Noor'))
  playerRows[0].querySelector<HTMLTableCellElement>('td')!.click()
  await vi.waitFor(() => expect(document.querySelector('.report-player-card h2')?.textContent).toBe('Sari'))
  document.querySelector<HTMLButtonElement>('.report-share')!.click()
  await vi.waitFor(() => expect(downloads).toHaveLength(2))
  expect(createPlayerReportPngs).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({
        playerName: 'Sari',
        homeLogoUrl: 'data:image/svg+xml,<svg/>',
        awayLogoUrl: 'data:image/svg+xml,<svg/>',
      }),
      expect.objectContaining({ playerName: 'Noor' }),
    ]),
  )
  expect(downloads).toEqual(['20261110_sari_stats.png', '20261110_noor_stats.png'])
  expect(document.querySelector('.report-team-tabs')).toBeNull()
  expect(document.querySelector('.report-box-score')?.textContent).not.toContain('Morris')
  document.querySelector<HTMLButtonElement>('.report-player-carousel button:last-child')!.click()
  await vi.waitFor(() => expect(document.querySelector('.report-player-card h2')?.textContent).toBe('Noor'))
  expect(document.querySelector('.page-header button')).toBeNull()
})
