// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import UpcomingGamesPage from './UpcomingGamesPage.vue'
import { useFavoriteTeams } from '../composables/useFavoriteTeams'
import { useTeamScope } from '../composables/useTeamScope'
import { joinMatchSession, listMatchSessions, openScheduleSession, transferMatchScorer } from '../services/sharedMatch'
import { loadMatchScorers } from '../services/statistics'
import { loadSchedule } from '../services/zoebasSchedule'
import { scheduleTabStorageKey, saveScheduleTab } from '../services/scheduleTab'
import { loadMatchLocationPolicy, requestMatchLocation } from '../services/matchLocation'

vi.mock('../services/matchLocation', async (importOriginal) => {
  const original = await importOriginal<typeof import('../services/matchLocation')>()
  return {
    ...original,
    loadMatchLocationPolicy: vi.fn(async () => ({ enabled: true, maxDistanceMetres: 100 })),
    requestMatchLocation: vi.fn(async () => ({ latitude: 52.1, longitude: 4.3 })),
  }
})
vi.mock('../services/sharedMatch', () => ({
  listMatchSessions: vi.fn(async () => [
    {
      id: 'match',
      startsAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      teams: [
        { id: 'home', name: 'Team A', color: '#000' },
        { id: 'away', name: 'Team B', color: '#fff' },
      ],
      scheduleId: 'game-a',
      status: 'open',
      closed: false,
      canClose: false,
      canReview: false,
    },
  ]),
  closeMatchSession: vi.fn(),
  openScheduleSession: vi.fn(),
  joinMatchSession: vi.fn(async () => ({ link: { matchId: 'match', trackerId: 'me' } })),
  transferMatchScorer: vi.fn(async () => {}),
}))
vi.mock('../services/statistics', () => ({ loadMatchScorers: vi.fn() }))
const scorerInfo = (scorerId: string | null) => ({ finishedAt: null, officialTrackerId: null, scorerId, scorers: [] })
vi.mock('../services/zoebasSchedule', () => {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    loadSchedule: vi.fn(async () => [
      {
        id: 'game-a',
        kind: 'program',
        date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        startTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: '',
      },
    ]),
  }
})

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  window.history.replaceState({}, '', '/')
  window.localStorage.removeItem(scheduleTabStorageKey)
  useTeamScope().selectScope('all')
  vi.restoreAllMocks()
})

describe('upcoming sessions', () => {
  it('shows only history content in the history view', async () => {
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          view: 'history',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Historie'))
    expect(document.body.textContent).not.toContain('Aankomende wedstrijden')
    expect(document.body.querySelector('.practice-open-game')).toBeNull()
  })

  it('shows the database connection indicator on the profile button', () => {
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          connection: 'offline',
          connectionLabel: 'Geen verbinding met de online database',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const profileButton = document.querySelector<HTMLButtonElement>('.avatar')
    expect(profileButton?.getAttribute('aria-label')).toContain('Geen verbinding met de online database')
    expect(profileButton?.querySelector('.profile-connection-dot')?.className).toContain('!bg-[#c65a51]')
  })

  it('lists the running practice game of this device as live today and resumes it on tap', async () => {
    const resume = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: false,
          hasCurrentGame: true,
          currentMatchId: null,
          displayName: 'Scorer',
          onResume: resume,
          practiceGame: { homeTeam: 'X12-1', awayTeam: 'Vrienden', homeScore: 6, awayScore: 4, startTime: '19:30' },
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    const card = document.querySelector('.practice-open-game')!
    expect(card.textContent).toContain('Vrienden')
    expect(card.querySelector('.schedule-score.is-live')?.textContent).toContain('6 – 4')
    expect(card.querySelector('.live-score-label')?.textContent).toBe('Live')
    expect(document.body.textContent).not.toContain('Geen wedstrijden vandaag.')
    card.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    expect(resume).toHaveBeenCalled()
  })

  it('blocks opening another game while a game is active and resumes the active game on tap', async () => {
    const resume = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: true,
          currentMatchId: 'match',
          displayName: 'Scorer',
          onJoin: vi.fn(),
          onResume: resume,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    const trigger = document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!
    expect(trigger.disabled).toBe(false)
    trigger.click()
    expect(resume).toHaveBeenCalled()
    expect(document.querySelector('.join-side-picker')).toBeNull()
  })

  it('shows the official live score from FOYS when today has no local live session', async () => {
    const now = new Date()
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-live',
        kind: 'result',
        date,
        startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: 28,
        awayScore: 24,
        status: 'Live',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game.is-live')).not.toBeNull())
    expect(document.querySelector('.schedule-score.is-live')?.textContent).toContain('28 – 24')
    expect(document.querySelector('.live-score-label')?.textContent).toBe('Live')
  })

  it('does not block an official live game when the device time is behind its schedule', async () => {
    const now = new Date()
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-live-ahead',
        kind: 'result',
        date,
        startTime: '23:59',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: 0,
        awayScore: 0,
        status: 'Live',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game.is-live')).not.toBeNull())
    expect(document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.disabled).toBe(false)
  })

  it('keeps an active session open when FOYS marks the game as final', async () => {
    const now = new Date()
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-a',
        kind: 'result',
        date,
        startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: 28,
        awayScore: 24,
        status: 'Final',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-open-trigger')).not.toBeNull())
    expect(document.querySelectorAll('.schedule-game')).toHaveLength(1)
    expect(document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.disabled).toBe(false)
  })

  it('hides a closed Watchtower session while FOYS still reports the game as live', async () => {
    const now = new Date()
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    vi.mocked(listMatchSessions).mockResolvedValueOnce([
      {
        id: 'closed-match',
        scheduleId: 'game-a',
        startsAt: new Date(now.getTime() - 121 * 60_000).toISOString(),
        teams: [
          { id: 'home', name: 'Team A', color: '#000' },
          { id: 'away', name: 'Team B', color: '#fff' },
        ],
        status: 'closed',
        closed: true,
        canClose: false,
        canReview: false,
      },
    ])
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-a',
        kind: 'result',
        date,
        startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: 28,
        awayScore: 24,
        status: 'Live',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(loadSchedule).toHaveBeenCalled())
    expect(document.querySelector('.schedule-game')).toBeNull()
  })

  it('opens a tomorrow game locally during time travel without contacting Supabase', async () => {
    window.history.replaceState({}, '', '/?timeTravel=tomorrow')
    const tomorrow = new Date(Date.now() + 86_400_000)
    const date = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
    vi.mocked(listMatchSessions).mockResolvedValueOnce([
      {
        id: 'future-match',
        startsAt: tomorrow.toISOString(),
        teams: [
          { id: 'home', name: 'Team A', color: '#000' },
          { id: 'away', name: 'Team B', color: '#fff' },
        ],
        scheduleId: 'game-tomorrow',
        status: 'closed',
        closed: true,
        canClose: false,
        canReview: false,
      },
    ])
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-tomorrow',
        kind: 'program',
        date,
        startTime: '18:00',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: true,
          currentMatchId: 'another-match',
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector<HTMLButtonElement>('.schedule-open-trigger')).not.toBeNull())
    const trigger = document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!
    expect(trigger.disabled).toBe(false)
    trigger.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    expect(joinMatchSession).not.toHaveBeenCalled()
  })

  it('marks a joinable game as ready well before its scheduled start', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-11-10T10:00:00.000Z').getTime())
    vi.mocked(listMatchSessions).mockResolvedValueOnce([])
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-ready',
        kind: 'program',
        date: '2026-11-10',
        startTime: '13:00',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: 'Sporthal',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('[data-status="ready"]')).not.toBeNull())
    expect(document.querySelector('[data-status="ready"]')?.textContent).toBe('Klaar om te starten')
    expect(document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.disabled).toBe(false)
  })

  it('lets you become the scorer of a game without one, after a disclaimer and a choice of team', async () => {
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo(null))
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    expect(joinMatchSession).toHaveBeenCalledWith('match', 'Scorer')
    expect(document.querySelectorAll<HTMLButtonElement>('.role-option')[1].disabled).toBe(false)

    document.querySelectorAll<HTMLButtonElement>('.role-option')[0].click()
    await vi.waitFor(() => expect(document.querySelector('.role-disclaimer')).not.toBeNull())
    expect(document.querySelector('.role-disclaimer')!.textContent).toContain('verantwoordelijk')
    document.querySelectorAll<HTMLButtonElement>('.join-side-option')[1].click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.disabled).toBe(false),
    )
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() =>
      expect(join).toHaveBeenCalledWith('match', 'away', expect.objectContaining({ id: 'game-a' })),
    )
    expect(transferMatchScorer).toHaveBeenCalledWith('match', { latitude: 52.1, longitude: 4.3 })
  })

  it('automatically records the Zoebas side when Zoebas plays away', async () => {
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-a',
        kind: 'result',
        date: new Date().toISOString().slice(0, 10),
        startTime: new Date().toTimeString().slice(0, 5),
        homeTeam: "Cady '73 X14-1",
        awayTeam: 'X14-1',
        homeClub: "Cady '73",
        awayClub: 'Zoebas',
        homeScore: 10,
        awayScore: 12,
        status: 'Live',
        venue: 'Sporthal',
      },
    ])
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo(null))
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.role-option')!.click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    const options = document.querySelectorAll<HTMLButtonElement>('.join-side-option')
    expect(options[0].disabled).toBe(true)
    expect(options[1].disabled).toBe(false)
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() =>
      expect(join).toHaveBeenCalledWith('match', 'away', expect.objectContaining({ id: 'game-a' })),
    )
  })

  it('lets you choose to watch along instead, and watches directly when the game already has a scorer', async () => {
    vi.mocked(loadMatchScorers)
      .mockResolvedValueOnce(scorerInfo(null))
      .mockResolvedValueOnce(scorerInfo('someone-else'))
    const view = vi.fn()
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Viewer',
          onJoin: join,
          onView: view,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.role-option')[1].click()
    expect(view).toHaveBeenCalledWith('match')
    await vi.waitFor(() => expect(document.querySelector('.role-options')).toBeNull())

    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(view).toHaveBeenCalledTimes(2))
    expect(document.querySelector('.role-options')).toBeNull()
    expect(transferMatchScorer).not.toHaveBeenCalled()
    expect(join).not.toHaveBeenCalled()
  })

  it('resumes as the scorer when this device already is the scorer of the game', async () => {
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo('me'))
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() =>
      expect(join).toHaveBeenCalledWith('match', 'home', expect.objectContaining({ id: 'game-a' })),
    )
    expect(document.querySelector('.role-options')).toBeNull()
  })

  it('shows why taking the scorer role failed', async () => {
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo(null))
    vi.mocked(transferMatchScorer).mockRejectedValueOnce(new Error('Taking over is not possible for this match'))
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.role-option')[0].click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.join-side-option')[0].click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.disabled).toBe(false),
    )
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toContain('niet worden'))
    expect(join).not.toHaveBeenCalled()
  })

  it('does not make someone the scorer when location access is denied', async () => {
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo(null))
    vi.mocked(requestMatchLocation).mockRejectedValueOnce(
      new (await import('../services/matchLocation')).MatchLocationError('denied'),
    )
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.role-option')[0].click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.join-side-option')!.click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.disabled).toBe(false),
    )
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toContain('geweigerd'))
    expect(transferMatchScorer).not.toHaveBeenCalled()
    expect(join).not.toHaveBeenCalled()
  })

  it('does not request a browser location when the admin restriction is disabled', async () => {
    vi.mocked(loadMatchScorers).mockResolvedValueOnce(scorerInfo(null))
    vi.mocked(loadMatchLocationPolicy)
      .mockResolvedValueOnce({ enabled: false, maxDistanceMetres: 250 })
      .mockResolvedValueOnce({ enabled: false, maxDistanceMetres: 250 })
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-game')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.role-option')[0].click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.join-side-option')!.click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.disabled).toBe(false),
    )
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() => expect(join).toHaveBeenCalled())
    expect(requestMatchLocation).not.toHaveBeenCalled()
    expect(transferMatchScorer).toHaveBeenCalledWith('match', undefined)
  })

  it('lets you watch a game nobody has started yet: the session opens without a scorer', async () => {
    const now = new Date()
    const pad = (value: number) => String(value).padStart(2, '0')
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-b',
        kind: 'program',
        date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        startTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        homeTeam: 'Team C',
        awayTeam: 'Team D',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: '',
      },
    ])
    vi.mocked(openScheduleSession).mockResolvedValueOnce({ link: { matchId: 'new-match' } } as never)
    const view = vi.fn()
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Viewer',
          onJoin: join,
          onView: view,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-open-trigger')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.role-option')[1].click()
    await vi.waitFor(() => expect(view).toHaveBeenCalledWith('new-match'))
    expect(openScheduleSession).toHaveBeenCalledWith('game-b', expect.any(Object), 'Viewer')
    expect(transferMatchScorer).not.toHaveBeenCalled()
    expect(join).not.toHaveBeenCalled()
  })

  it('opens the session and becomes its scorer when nobody has started a scheduled game yet', async () => {
    const now = new Date()
    const pad = (value: number) => String(value).padStart(2, '0')
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-b',
        kind: 'program',
        date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        startTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        homeTeam: 'Team C',
        awayTeam: 'Team D',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: '',
      },
    ])
    vi.mocked(openScheduleSession).mockResolvedValueOnce({ link: { matchId: 'new-match' } } as never)
    const join = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'First',
          onJoin: join,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-open-trigger')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.schedule-open-trigger')!.click()
    await vi.waitFor(() => expect(document.querySelector('.role-options')).not.toBeNull())
    expect(document.querySelectorAll<HTMLButtonElement>('.role-option')[1].disabled).toBe(false)
    expect(document.querySelector('.role-notice')?.textContent).toContain('Er is nog geen scorer')
    expect(joinMatchSession).not.toHaveBeenCalled()
    document.querySelectorAll<HTMLButtonElement>('.role-option')[0].click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    document.querySelectorAll<HTMLButtonElement>('.join-side-option')[0].click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.disabled).toBe(false),
    )
    document.querySelector<HTMLButtonElement>('.join-side-picker .match-sync-primary')!.click()
    await vi.waitFor(() =>
      expect(join).toHaveBeenCalledWith('new-match', 'home', expect.objectContaining({ id: 'game-b' })),
    )
    expect(transferMatchScorer).toHaveBeenCalledWith('new-match', { latitude: 52.1, longitude: 4.3 })
    expect(openScheduleSession).toHaveBeenCalledWith(
      'game-b',
      expect.objectContaining({
        teams: [expect.objectContaining({ name: 'Team C' }), expect.objectContaining({ name: 'Team D' })],
      }),
      'First',
    )
  })

  it('shows the ranking position of a team in an upcoming game', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000)
    const pad = (value: number) => String(value).padStart(2, '0')
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'game-p',
        kind: 'program',
        date: `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`,
        startTime: '18:00',
        homeTeam: 'X12-1',
        awayTeam: 'Team B',
        homeScore: null,
        awayScore: null,
        status: '',
        venue: '',
        homePosition: 2,
        awayPosition: null,
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: vi.fn(),
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.schedule-position')?.textContent).toBe('(2)'))
    expect(document.querySelectorAll('.schedule-position')).toHaveLength(1)
  })

  it('groups history per day with the first two sections expanded and labels games with statistics', async () => {
    const result = (id: string, date: string, hasStats: boolean) => ({
      id,
      kind: 'result' as const,
      date,
      startTime: '18:00',
      homeTeam: 'Team A',
      awayTeam: 'Team B',
      homeScore: 60,
      awayScore: 55,
      status: 'Finished',
      venue: '',
      hasStats,
    })
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      result('r1', '2026-11-10', true),
      result('r2', '2026-11-10', false),
      result('r3', '2026-11-09', false),
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: vi.fn(),
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelectorAll('details.history-day')).toHaveLength(2))
    const days = [...document.querySelectorAll<HTMLDetailsElement>('details.history-day')]
    expect(days.map((day) => day.open)).toEqual([true, true])
    expect(days[0].querySelectorAll('article')).toHaveLength(2)
    expect(document.querySelectorAll('.stats-label.has-stats')).toHaveLength(1)
    expect(document.querySelectorAll('.stats-label.no-stats')).toHaveLength(2)
  })

  it('opens the Watchtower version from a historical FOYS game', async () => {
    const result = {
      id: 'r1',
      kind: 'result' as const,
      date: '2026-11-10',
      startTime: '18:00',
      homeTeam: 'Team A',
      awayTeam: 'Team B',
      homeScore: 60,
      awayScore: 55,
      status: 'Finished',
      venue: '',
      hasStats: true,
    }
    const session = {
      id: 'watchtower-match',
      scheduleId: 'r1',
      startsAt: '2026-11-10T17:00:00.000Z',
      loggingStartedAt: '2026-11-10T17:43:12.000Z',
      teams: [
        { id: 'home', name: 'Team A', color: '#000' },
        { id: 'away', name: 'Team B', color: '#fff' },
      ],
      status: 'final' as const,
      closed: true,
      canClose: false,
      canReview: false,
      homeScore: 58,
      awayScore: 57,
    }
    vi.mocked(listMatchSessions).mockResolvedValueOnce([session])
    vi.mocked(loadSchedule).mockResolvedValueOnce([result])
    const statistics = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onStatistics: statistics,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelector('.stats-label.has-stats')).not.toBeNull())
    const watchtowerButton = document.querySelector<HTMLButtonElement>('.stats-label.has-stats')!
    expect(watchtowerButton.textContent).toBe('Watchtower-versie bekijken')
    expect(document.querySelector('.schedule-time')?.getAttribute('title')).toContain('Loggen gestart:')
    watchtowerButton.click()
    expect(statistics).toHaveBeenCalledWith(result, session)
  })

  it('puts completed report data in the separate test games mode', async () => {
    window.history.replaceState({}, '', '/?serverScenario=completed-report')
    const testGame = {
      id: 'scenario-game',
      kind: 'result' as const,
      date: '2026-11-10',
      startTime: '18:00',
      homeTeam: 'Cady',
      awayTeam: 'Zoebas',
      homeScore: 18,
      awayScore: 16,
      status: 'Final',
      venue: 'Testhal',
    }
    const regularGame = { ...testGame, id: 'regular-game', homeTeam: 'Team A', awayTeam: 'Team B' }
    const session = {
      id: 'scenario-match',
      scheduleId: 'scenario-game',
      startsAt: '2026-11-10T17:00:00.000Z',
      teams: [
        { id: 'home', name: 'Cady', color: '#000' },
        { id: 'away', name: 'Zoebas', color: '#fff' },
      ],
      status: 'final' as const,
      closed: true,
      canClose: false,
      canReview: false,
    }
    vi.mocked(listMatchSessions).mockResolvedValueOnce([session])
    vi.mocked(loadSchedule).mockResolvedValueOnce([testGame, regularGame])
    const statistics = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onStatistics: statistics,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.querySelector('.history-day .stats-label.has-stats')).not.toBeNull())
    expect(document.querySelector('.server-diagnostics')).not.toBeNull()
    const modes = [...document.querySelectorAll<HTMLButtonElement>('.schedule-filter-option')]
    expect(modes.map((button) => button.textContent)).toEqual(['Favorieten', 'Testwedstrijden', 'Alle teams'])
    expect(modes[1].getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelectorAll('.history-day article')).toHaveLength(2)
    document.querySelector<HTMLButtonElement>('.history-day .stats-label.has-stats')!.click()
    expect(statistics).toHaveBeenCalledWith(testGame, session)
  })

  it('filters on favorites and reopens the team editor from the header menu', async () => {
    useFavoriteTeams().setFavorites(['Team A'])
    useTeamScope().selectScope('mine')
    const result = (id: string, homeTeam: string, awayTeam: string) => ({
      id,
      kind: 'result' as const,
      date: '2026-11-08',
      startTime: '18:00',
      homeTeam,
      awayTeam,
      homeScore: 60,
      awayScore: 55,
      status: 'Finished',
      venue: '',
      hasStats: false,
    })

    vi.mocked(loadSchedule).mockResolvedValueOnce([result('m1', 'Team A', 'Team B'), result('m2', 'Team C', 'Team D')])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: vi.fn(),
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.querySelectorAll('.history-day article')).toHaveLength(1))
    expect(document.querySelector('details.history-day')).toBeNull()
    expect(
      [...document.querySelectorAll<HTMLButtonElement>('.schedule-filter-option')].map((button) => button.textContent),
    ).toEqual(['Team A', 'Favorieten', 'Testwedstrijden', 'Alle teams'])
    expect(document.querySelector('.landing-toggle .is-active')?.textContent).toBe('Favorieten')
    const changeButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'Favorieten wijzigen',
    )!
    changeButton.click()
    await vi.waitFor(() => expect(document.querySelector('.my-teams-editor')).not.toBeNull())
    expect(document.querySelector('.my-teams-editor')).not.toBeNull()
    expect(document.querySelector('.my-teams-change')).toBeNull()
    useFavoriteTeams().setFavorites([])
  })

  it('selects all teams except test teams and only saves once at least one team is chosen', async () => {
    useFavoriteTeams().setFavorites([])
    const game = (id: string, homeTeam: string, awayTeam: string, homeClub: string, awayClub: string) => ({
      id,
      kind: 'result' as const,
      date: '2026-11-08',
      startTime: '18:00',
      homeTeam,
      awayTeam,
      homeClub,
      awayClub,
      homeScore: 60,
      awayScore: 55,
      status: 'Finished',
      venue: '',
      hasStats: false,
    })
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      game('m1', 'V12-1', 'Team X', 'Zoebas', 'Other'),
      game('test-game-1', 'Test A', 'Test B', 'Zoebas', 'Zoebas'),
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: vi.fn(),
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(loadSchedule).toHaveBeenCalled())
    const button = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === label)!
    const selected = () =>
      [...document.querySelectorAll('.favorite-team-tile.is-favorite')].map((tile) => tile.getAttribute('aria-label'))
    button('Favorieten').click()
    await vi.waitFor(() => expect(document.querySelector('.favorite-team-tile')).not.toBeNull())
    expect(document.body.textContent).not.toContain('Test A')
    expect(document.body.textContent).not.toContain('Test B')
    button('Selecteer alles').click()
    await vi.waitFor(() => expect(selected()).toEqual(['V12-1']))
    button('Deselecteer alles').click()
    await vi.waitFor(() => expect(selected()).toEqual([]))
    expect(button('Opslaan').disabled).toBe(true)
    button('Selecteer alles').click()
    await vi.waitFor(() => expect(button('Opslaan').disabled).toBe(false))
    button('Opslaan').click()
    await vi.waitFor(() => expect(document.querySelector('.my-teams-editor')).toBeNull())
    expect(document.querySelector('.landing-toggle .is-active')?.textContent).toBe('Favorieten')
    expect(document.querySelector('.my-teams-change')).toBeNull()
    useFavoriteTeams().setFavorites([])
  })

  it('shows Globetrotters and Generals only in test games mode', async () => {
    const result = (id: string, homeTeam: string, awayTeam: string) => ({
      id,
      kind: 'result' as const,
      date: '2026-11-10',
      startTime: '18:00',
      homeTeam,
      awayTeam,
      homeScore: 60,
      awayScore: 55,
      status: 'Finished',
      venue: '',
      hasStats: false,
    })
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      result('normal-game', 'Team A', 'Team B'),
      result('foys-game', 'Harlem Globetrotters', 'Washington Generals'),
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.querySelectorAll('.history-day article')).toHaveLength(1))
    expect(document.body.textContent).not.toContain('Harlem Globetrotters')
    const testButton = [...document.querySelectorAll<HTMLButtonElement>('.schedule-filter-option')].find(
      (button) => button.textContent === 'Testwedstrijden',
    )!
    testButton.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Harlem Globetrotters'))
    expect(document.querySelectorAll('.history-day article')).toHaveLength(2)
    expect(document.querySelectorAll('.history-day .stats-label.has-stats')).toHaveLength(1)
    expect(document.body.textContent).not.toContain('Team A')
  })

  it('restores the last selected schedule tab', async () => {
    saveScheduleTab('test')
    vi.mocked(loadSchedule).mockResolvedValueOnce([
      {
        id: 'foys-game',
        kind: 'result',
        date: '2026-11-10',
        startTime: '18:00',
        homeTeam: 'Harlem Globetrotters',
        awayTeam: 'Washington Generals',
        homeScore: 60,
        awayScore: 55,
        status: 'Finished',
        venue: '',
      },
    ])
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Harlem Globetrotters'))
    const selected = document.querySelector<HTMLButtonElement>('.landing-toggle [aria-pressed="true"]')
    expect(selected?.textContent).toBe('Testwedstrijden')
  })

  it('offers the practice game under the empty overview', async () => {
    vi.mocked(loadSchedule).mockResolvedValueOnce([])
    const practice = vi.fn()
    app = createApp({
      render: () =>
        h(UpcomingGamesPage, {
          configured: true,
          hasCurrentGame: false,
          currentMatchId: null,
          displayName: 'Scorer',
          onJoin: vi.fn(),
          onPractice: practice,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => expect(document.body.textContent).toContain('Er zijn geen officiële wedstrijden vandaag.'))
    const testButton = [...document.querySelectorAll<HTMLButtonElement>('.schedule-filter-option')].find(
      (button) => button.textContent === 'Testwedstrijden',
    )!
    testButton.click()
    await vi.waitFor(() => expect(document.querySelector('.server-diagnostics')).not.toBeNull())
    const diagnostics = document.querySelector<HTMLDetailsElement>('.server-diagnostics')!
    diagnostics.open = true
    expect(diagnostics.textContent).toContain('Serverdiagnose')
    expect(diagnostics.textContent).toContain('Agenda-items')
    const practiceButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) => item.textContent === 'Oefenwedstrijd starten',
    )!
    practiceButton.click()
    expect(practice).toHaveBeenCalledOnce()
  })
})
