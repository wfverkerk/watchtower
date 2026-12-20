// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import type { GameAction, RecentAction, Team } from '../../domain/game'
import ActivityPanel from './ActivityPanel.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('activity entries', () => {
  it('animates newly inserted entries in their team color without reanimating existing entries', async () => {
    const teams: Team[] = [
      { id: 'home', name: 'Home team', color: '#f26a36' },
      { id: 'away', name: 'Away team', color: '#5d72d9' },
    ]
    const action = (id: string, teamId: string, createdAt: number): GameAction => ({
      id,
      teamId,
      createdAt,
      playerId: teamId === 'home' ? 'p1' : null,
      type: 'score',
      value: 1,
    })
    const recent = ref<RecentAction[]>([{ action: action('old', 'home', 1), assistName: '' }])
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams,
          recentActions: recent.value,
          timeline: [],
          youth: false,
          teamStats: [],
          players: [],
          playerName: () => 'Alex',
          canUndo: true,
          playerFouls: {},
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await nextTick()
    const old = document.querySelector<HTMLElement>('.activity-row')!
    expect(old.classList.contains('activity-enter-active')).toBe(false)
    recent.value = [
      { action: action('new', 'away', 2), assistName: '' },
      { action: action('old', 'home', 1), assistName: '' },
    ]
    await nextTick()
    const rows = document.querySelectorAll<HTMLElement>('.activity-row')
    expect(rows[0]?.classList.contains('activity-enter-active')).toBe(true)
    expect(rows[0]?.style.getPropertyValue('--activity-color')).toBe('#5d72d9')
    expect(rows[1]).toBe(old)
    expect(old.classList.contains('activity-enter-active')).toBe(false)
  })

  it('shows mockup labels in action-first order', () => {
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [{ id: 'home', name: 'Home', color: '#f26a36' }],
          recentActions: [
            {
              action: {
                id: 'foul',
                playerId: 'p1',
                teamId: 'home',
                type: 'foul',
                value: 1,
                createdAt: 1,
                foulType: 'P',
              },
              assistName: '',
              personalFoulNumber: 2,
            },
          ],
          timeline: [],
          youth: false,
          teamStats: [],
          playerName: () => 'Alex',
          playerNumber: () => '23',
          canUndo: false,
          playerFouls: { p1: 2 },
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(document.querySelector('.activity-panel h2')?.textContent).toContain('Game timeline')
    expect(document.querySelector('.timeline-action')?.textContent).toBe('Personal foul')
    expect(document.querySelector('.timeline-jersey-number')?.textContent).toBe('23')
    expect(document.querySelector('.timeline-player')?.textContent).toBe('Alex')
    expect(document.querySelector('.timeline-foul-number')?.textContent).toBe('P2')
  })

  it('uses compact rebound, substitution and period markers', () => {
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [{ id: 'home', name: 'Home', color: '#f26a36' }],
          recentActions: [
            {
              action: {
                id: 'rebound',
                playerId: 'p1',
                teamId: 'home',
                type: 'defensive_rebound',
                value: 1,
                createdAt: 3,
              },
              assistName: '',
            },
          ],
          timeline: [
            {
              id: 'substitution',
              type: 'substitution',
              period: 2,
              createdAt: 2,
              out: [],
              in: [{ id: 'p1', name: 'Alex', jerseyNumber: '23' }],
            },
            { id: 'period', type: 'period_start', period: 2, createdAt: 1 },
          ],
          youth: false,
          teamStats: [],
          playerName: () => 'Alex',
          playerNumber: () => '23',
          canUndo: false,
          playerFouls: {},
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(Array.from(document.querySelectorAll('.activity-action-icon')).map((item) => item.textContent)).toEqual([
      'REB',
      'SUB',
      '◷',
    ])
    expect(document.querySelectorAll('.activity-period')).toHaveLength(1)
  })
})
