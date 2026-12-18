// @vitest-environment happy-dom
import { createApp, h, type App } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import MatchStatisticsPage from './MatchStatisticsPage.vue'

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

it('shows a match-specific statistics shell and returns to history', () => {
  const close = vi.fn()
  app = createApp({
    render: () => h(MatchStatisticsPage, {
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
      },
      session: {
        id: 'watchtower-match',
        scheduleId: 'schedule-match',
        startsAt: '2026-11-10T17:00:00.000Z',
        teams: [{ id: 'home', name: 'Team A', color: '#000' }, { id: 'away', name: 'Team B', color: '#fff' }],
        status: 'final',
        closed: true,
        canClose: false,
        canReview: false,
      },
      onClose: close,
    }),
  })
  app.mount(document.body.appendChild(document.createElement('div')))

  expect(document.querySelector('.statistics-page')?.getAttribute('data-match-id')).toBe('watchtower-match')
  expect(document.body.textContent).toContain('Team A – Team B')
  expect(document.body.textContent).toContain('De inhoud van deze statistiekenpagina wordt later ingevuld.')
  document.querySelector<HTMLButtonElement>('button')!.click()
  expect(close).toHaveBeenCalledOnce()
})
