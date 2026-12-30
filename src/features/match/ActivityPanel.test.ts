// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import { useOpponentTeams } from '../../composables/useOpponentTeams'
import type { GameAction, RecentAction, Team } from '../../domain/game'
import ActivityPanel from './ActivityPanel.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  useOpponentTeams().teams.value = []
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
    expect(document.querySelector('.timeline-action')?.textContent).toBe('Foul (P)')
    expect(document.querySelector('.timeline-jersey-number')?.textContent).toBe('23')
    expect(document.querySelector('.timeline-player')?.textContent).toBe('Alex')
    expect(document.querySelector('.timeline-foul-number')?.textContent).toBe('P2')
    expect(document.querySelector('.activity-action-icon')?.classList).toContain('activity-icon-incident')
  })

  it('shows the opponent club pretty name in the scorer timeline', () => {
    useOpponentTeams().teams.value = [
      {
        id: 'opponent',
        name: 'BC Utrecht Cangeroes',
        prettyName: 'Cangeroes',
        logoFile: null,
      },
    ]
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [
            { id: 'home', name: 'U12-1', club: 'Zoebas', color: '#f26a36' },
            {
              id: 'away',
              name: 'U12-1',
              club: 'BC Utrecht Cangeroes',
              color: '#5d72d9',
            },
          ],
          recentActions: [
            {
              action: {
                id: 'opponent-score',
                playerId: null,
                teamId: 'away',
                type: 'score',
                value: 2,
                createdAt: 1,
              },
              assistName: '',
            },
          ],
          timeline: [],
          youth: false,
          teamStats: [],
          playerName: () => '',
          canUndo: false,
          playerFouls: {},
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(document.querySelector('.timeline-player')?.textContent).toBe('Cangeroes')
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
    expect(document.querySelector('.activity-action-icon')?.classList).toContain('activity-icon-default')
    expect(document.querySelectorAll('.activity-period')).toHaveLength(1)
  })

  it('groups multiple substitutions into two player columns and one chevron', () => {
    const edited = vi.fn()
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [{ id: 'home', name: 'Home', color: '#f26a36' }],
          recentActions: [],
          timeline: [
            {
              id: 'substitution',
              type: 'substitution',
              period: 2,
              createdAt: 1,
              out: [
                { id: 'p1', name: 'Alex', jerseyNumber: '23' },
                { id: 'p2', name: 'Bo', jerseyNumber: '11' },
              ],
              in: [
                { id: 'p3', name: 'Casey', jerseyNumber: '7' },
                { id: 'p4', name: 'Daan', jerseyNumber: '9' },
              ],
            },
          ],
          youth: false,
          teamStats: [],
          playerName: () => '',
          canUndo: false,
          playerFouls: {},
          mockupLabels: true,
          onEditSubstitution: edited,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const substitution = document.querySelector('.timeline-substitution')!
    expect(substitution.querySelectorAll('.timeline-substitution-column')).toHaveLength(2)
    expect(substitution.querySelectorAll('.timeline-substitution-player')).toHaveLength(4)
    expect(substitution.querySelectorAll('.timeline-chevron')).toHaveLength(1)
    expect(
      Array.from(substitution.querySelector('.timeline-substitution-out')!.querySelectorAll('.timeline-player')).map(
        (player) => player.textContent,
      ),
    ).toEqual(['Alex', 'Bo'])
    expect(
      Array.from(substitution.querySelector('.timeline-substitution-in')!.querySelectorAll('.timeline-player')).map(
        (player) => player.textContent,
      ),
    ).toEqual(['Casey', 'Daan'])
    document.querySelector<HTMLButtonElement>('.activity-edit')?.click()
    expect(edited).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'substitution',
        type: 'substitution',
      }),
    )
  })

  it('edits the linked missed shot for an opponent defensive rebound', () => {
    const missedShot: GameAction = {
      id: 'miss',
      playerId: 'p1',
      teamId: 'home',
      type: 'missed_shot',
      value: 2,
      createdAt: 1,
      groupId: 'miss-group',
    }
    const defensiveRebound: GameAction = {
      id: 'rebound',
      playerId: null,
      teamId: 'away',
      type: 'defensive_rebound',
      value: 1,
      createdAt: 2,
      groupId: 'miss-group',
    }
    const edited = vi.fn()
    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [
            { id: 'home', name: 'Home', color: '#f26a36' },
            { id: 'away', name: 'Away', color: '#5cc8ff' },
          ],
          recentActions: [
            { action: defensiveRebound, assistName: '' },
            { action: missedShot, assistName: '' },
          ],
          timeline: [],
          youth: false,
          teamStats: [],
          playerName: () => 'Alex',
          canUndo: false,
          playerFouls: {},
          onEditAction: edited,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const buttons = document.querySelectorAll<HTMLButtonElement>('.activity-edit')
    expect(buttons).toHaveLength(2)
    buttons[0]?.click()
    expect(edited).toHaveBeenCalledWith(missedShot)
  })

  it('condenses timeline rows only while their content overflows', async () => {
    let resizeCallback: ResizeObserverCallback | undefined
    class ResizeObserverMock {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock)

    app = createApp({
      render: () =>
        h(ActivityPanel, {
          teams: [{ id: 'home', name: 'Home', color: '#f26a36' }],
          recentActions: [
            {
              action: {
                id: 'assist',
                playerId: 'p1',
                teamId: 'home',
                type: 'score',
                value: 2,
                createdAt: 1,
              },
              assistName: 'Sam',
              assistPlayerId: 'p2',
            },
          ],
          timeline: [],
          youth: false,
          teamStats: [],
          playerName: () => 'Tim',
          playerNumber: () => '28',
          canUndo: false,
          playerFouls: {},
          mockupLabels: true,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    await nextTick()

    const list = document.querySelector<HTMLElement>('.activity-list')!
    const actionRow = document.querySelector<HTMLElement>('.timeline-flow')!
    const assistRow = document.querySelector<HTMLElement>('.timeline-linked-assist')!
    const playerRows = [actionRow, assistRow].map((row) => row.querySelector<HTMLElement>('.timeline-player')!)
    let availableWidth = 200
    for (const player of playerRows) {
      Object.defineProperties(player, {
        clientWidth: { configurable: true, get: () => availableWidth },
        scrollWidth: { configurable: true, get: () => 240 },
      })
    }

    resizeCallback?.([], {} as ResizeObserver)
    await vi.waitFor(() => {
      expect(actionRow.classList.contains('timeline-condensed')).toBe(true)
      expect(assistRow.classList.contains('timeline-condensed')).toBe(true)
    })

    availableWidth = 260
    expect(playerRows[0]?.scrollWidth).toBeLessThan(playerRows[0]?.clientWidth ?? 0)
    resizeCallback?.([], {} as ResizeObserver)
    await vi.waitFor(() => {
      expect(actionRow.classList.contains('timeline-condensed')).toBe(false)
      expect(assistRow.classList.contains('timeline-condensed')).toBe(false)
    })

    let scrollTop = 0
    Object.defineProperties(list, {
      clientHeight: { configurable: true, get: () => 100 },
      scrollHeight: { configurable: true, get: () => 300 },
      scrollTop: {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value
        },
      },
    })
    list.dispatchEvent(new Event('scroll'))
    expect(list.classList).toContain('can-scroll-down')
    expect(list.classList).not.toContain('can-scroll-up')

    list.scrollTop = 200
    list.dispatchEvent(new Event('scroll'))
    expect(list.classList).not.toContain('can-scroll-down')
    expect(list.classList).toContain('can-scroll-up')
  })
})
