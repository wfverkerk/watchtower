// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import { useOpponentTeams } from '../../composables/useOpponentTeams'
import Scoreboard from './Scoreboard.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  useOpponentTeams().teams.value = []
})

describe('scoreboard teams', () => {
  it('offers the back action when its label is provided', () => {
    const back = vi.fn()
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'A', color: '#f26a36' },
            { id: 'away', name: 'B', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: {},
          backLabel: 'Terug naar wedstrijden',
          onBack: back,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    const button = document.querySelector<HTMLButtonElement>('.scoreboard-back-button')!
    expect(button.getAttribute('aria-label')).toBe('Terug naar wedstrijden')
    button.click()
    expect(back).toHaveBeenCalledOnce()
    expect(document.querySelector('.scoreboard-settings-button')).toBeNull()
  })

  it('shows the club above the team name of a typed practice opponent', () => {
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'X12-1', color: '#f26a36' },
            { id: 'away', name: 'M16-1', club: 'Onbekende Club', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: {},
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    const away = document.querySelector<HTMLElement>('.away-score')!
    expect(away.querySelector('.team-club')?.textContent).toBe('Onbekende Club')
    expect(away.querySelector('.team-name')?.textContent).toBe('M16-1')
    expect(document.querySelector('.home-score .team-club')).toBeNull()
  })

  it('presents a club-only opponent as a club instead of a team name', () => {
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'X12-1', color: '#f26a36' },
            { id: 'away', name: "Fanatics '71", club: "Fanatics '71", color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: { away: 5 },
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const away = document.querySelector<HTMLElement>('.away-score')!
    expect(away.querySelector('.team-club')?.textContent).toBe("Fanatics '71")
    expect(away.querySelector('.team-name')).toBeNull()
    expect(away.querySelector('.foul-marker')).not.toBeNull()
  })

  it('uses a catalog pretty name for a long club name', () => {
    useOpponentTeams().teams.value = [
      {
        id: 'cangeroes',
        name: 'BC Utrecht Cangeroes',
        prettyName: 'Cangeroes',
        logoFile: null,
      },
    ]
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'X12-1', club: 'Zoebas', color: '#f26a36' },
            { id: 'away', name: 'X12-1', club: 'BC Utrecht Cangeroes', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: {},
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const away = document.querySelector<HTMLElement>('.away-score')!
    expect(away.querySelectorAll('.team-club')).toHaveLength(1)
    expect(away.querySelector('.team-club')?.textContent).toBe('Cangeroes')
    expect(away.querySelector('.team-club')?.getAttribute('title')).toBe('BC Utrecht Cangeroes')
  })

  it('keeps foul markers and score notifications on their own side', async () => {
    const notification = ref<{ id: number; teamId: string; value: 1 | 2 | 3 } | null>(null)
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'A', color: '#f26a36' },
            { id: 'away', name: 'B', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 2 },
            { id: 'away', points: 3 },
          ],
          scoreNotification: notification.value,
          gameStarted: true,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: { home: 5, away: 5 },
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    const home = document.querySelector<HTMLElement>('.home-score')!
    const away = document.querySelector<HTMLElement>('.away-score')!
    expect(away.getAttribute('aria-label')).toBe('B: 3')
    expect(home.querySelector('strong')?.textContent).toBe('2')
    expect(away.querySelector('strong')?.textContent).toBe('3')
    expect(home.querySelector('.team-name-row')?.firstElementChild?.classList.contains('foul-marker')).toBe(true)
    expect(away.querySelector('.team-name-row')?.lastElementChild?.classList.contains('foul-marker')).toBe(true)
    notification.value = { id: 1, teamId: 'away', value: 3 }
    await nextTick()
    expect(home.querySelector('.score-increment')).toBeNull()
    expect(away.querySelector('.score-increment')?.textContent).toBe('+3')
    away.querySelector('.score-increment')?.dispatchEvent(new Event('animationend'))
    await nextTick()
    expect(away.querySelector('.score-increment')).toBeNull()
  })

  it('shows the quarter between the scores, or the number for youth games', () => {
    const render = (youth: boolean, period: number) => {
      app?.unmount()
      app = createApp({
        render: () =>
          h(Scoreboard, {
            teams: [
              { id: 'home', name: 'A', color: '#f26a36' },
              { id: 'away', name: 'B', color: '#5d72d9' },
            ],
            scores: [
              { id: 'home', points: 0 },
              { id: 'away', points: 0 },
            ],
            scoreNotification: null,
            gameStarted: true,
            canStart: true,
            canStartNewMatch: false,
            youth,
            period,
            teamFouls: {},
          }),
      })
      app.mount(document.body.appendChild(document.createElement('div')))
      return document.querySelector('.score-period')?.textContent
    }
    expect(render(false, 2)).toBe('Q2')
    expect(render(true, 3)).toBe('3')
  })

  it('pads the period like the mockup in the scoring layout', () => {
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'A', color: '#f26a36' },
            { id: 'away', name: 'B', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: true,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          period: 4,
          teamFouls: {},
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    expect(document.querySelector('.score-period')?.textContent).toBe('Q4')
  })

  it('uses eight period labels and rows for youth games', async () => {
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'A', color: '#f26a36' },
            { id: 'away', name: 'B', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          periodScores: Array.from({ length: 8 }, (_, index) => ({
            period: index + 1,
            scores: [
              { id: 'home', points: 0 },
              { id: 'away', points: 0 },
            ],
          })),
          scoreNotification: null,
          gameStarted: true,
          canStart: true,
          canStartNewMatch: false,
          youth: true,
          period: 8,
          teamFouls: {},
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    expect(document.querySelector('.score-period')?.textContent).toBe('P8')
    document.querySelector<HTMLButtonElement>('.score-period')!.click()
    await nextTick()
    expect(document.querySelectorAll('.period-score-row')).toHaveLength(8)
  })

  it('opens period scores and exposes next-period and finish actions', async () => {
    const nextPeriod = vi.fn()
    const finishMatch = vi.fn()
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'X12-2', club: 'Zoebas', color: '#f6ae2d' },
            { id: 'away', name: 'X12-1', club: 'BC Tigers', color: '#5cc8ff' },
          ],
          scores: [
            { id: 'home', points: 18 },
            { id: 'away', points: 16 },
          ],
          periodScores: [
            {
              period: 1,
              scores: [
                { id: 'home', points: 10 },
                { id: 'away', points: 8 },
              ],
            },
            {
              period: 2,
              scores: [
                { id: 'home', points: 8 },
                { id: 'away', points: 8 },
              ],
            },
          ],
          scoreNotification: null,
          gameStarted: true,
          canFinishMatch: true,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          period: 2,
          teamFouls: {},
          mockupLabels: true,
          onNextPeriod: nextPeriod,
          onFinishMatch: finishMatch,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    document.querySelector<HTMLButtonElement>('.score-period')!.click()
    await nextTick()
    expect(document.querySelectorAll('.period-score-row')).toHaveLength(2)
    expect(document.querySelector('.period-score-row')?.textContent).toContain('Q1')
    document.querySelector<HTMLButtonElement>('.period-popover-primary')!.click()
    expect(nextPeriod).toHaveBeenCalledOnce()

    document.querySelector<HTMLButtonElement>('.score-period')!.click()
    await nextTick()
    document.querySelector<HTMLButtonElement>('.period-popover-finish')!.click()
    expect(finishMatch).toHaveBeenCalledOnce()
  })

  it('emits the chosen team color for that team', async () => {
    const change = vi.fn()
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'A', color: '#f26a36' },
            { id: 'away', name: 'B', color: '#5d72d9' },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: {},
          onTeamColorChange: change,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    document.querySelector<HTMLButtonElement>('.away-score .team-color-button')!.click()
    await nextTick()
    document.querySelector<HTMLButtonElement>('.away-score button[aria-label="#2fa37a"]')!.click()
    expect(change).toHaveBeenCalledWith('away', '#2fa37a')
  })

  it('does not offer a color choice for a Zoebas team', () => {
    app = createApp({
      render: () =>
        h(Scoreboard, {
          teams: [
            { id: 'home', name: 'X12-1', color: '#f26a36', zoebas: true },
            { id: 'away', name: 'X12-2', color: '#b8431c', zoebas: true },
          ],
          scores: [
            { id: 'home', points: 0 },
            { id: 'away', points: 0 },
          ],
          scoreNotification: null,
          gameStarted: false,
          canStart: true,
          canStartNewMatch: false,
          youth: false,
          teamFouls: {},
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    expect(document.querySelector('.away-score button.team-color-button')).toBeNull()
  })
})
