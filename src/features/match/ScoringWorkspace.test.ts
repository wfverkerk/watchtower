// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'
import { createInitialGameState, type Player } from '../../domain/game'
import ScoringWorkspace from './ScoringWorkspace.vue'

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

function workspaceProps() {
  const game = createInitialGameState('nl')
  game.teams[0].id = 'home'
  game.teams[1].id = 'away'
  return {
    game,
    scores: [
      { id: 'home', points: 0 },
      { id: 'away', points: 0 },
    ],
    scoreNotification: null,
    periodScores: [],
    canStart: true,
    canStartNewMatch: false,
    matchId: null,
    matchFinished: false,
    sharedInitialGame: null,
    homeCourtPlayers: [] as Player[],
    playerFouls: {},
    periodTeamFouls: {},
    selectedTeamId: 'home',
    selectedTeam: game.teams[0],
    teamPlayers: [],
    expertMode: false,
    recentActions: [],
    teamStats: [],
    playerName: () => '',
    pendingAction: null,
    pendingFlow: [],
    pendingFlowIndex: 0,
    pickerPlayers: [],
    pendingScorerId: '',
    pendingAssistId: null,
    pendingReboundId: null,
    editingActionId: null,
    pendingFoulType: null,
    pendingTurnoverType: 'turnover' as const,
    pendingShotLocation: null,
    lineupEditorOpen: false,
    draftCourtPlayerIds: [],
    nextPeriodLabel: 'Q2',
    startingPeriod: false,
    lineupError: '',
  }
}

describe('scoring workspace', () => {
  it('forwards scoring controls and navigation events', () => {
    const back = vi.fn()
    const opponentScore = vi.fn()
    const openLineupEditor = vi.fn()
    const props = workspaceProps()
    props.game.gameStarted = true
    props.game.period = 1
    app = createApp({
      render: () =>
        h(ScoringWorkspace, {
          ...props,
          onBack: back,
          onOpponentScore: opponentScore,
          onOpenLineupEditor: openLineupEditor,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    document.querySelector<HTMLButtonElement>('.scoreboard-back-button')!.click()
    document.querySelectorAll<HTMLButtonElement>('.opponent-actions button')[1].click()
    document.querySelector<HTMLButtonElement>('.lineup-change-button')!.click()

    expect(back).toHaveBeenCalledOnce()
    expect(opponentScore).toHaveBeenCalledWith(2)
    expect(openLineupEditor).toHaveBeenCalledOnce()
  })

  it('preserves live, completed, and dialog conditionals and classes', () => {
    const props = workspaceProps()
    props.game.gameStarted = true
    props.game.period = 1
    props.game.localFinishedAt = '2026-01-01T00:00:00.000Z'
    props.lineupEditorOpen = true
    props.game.players = [
      {
        id: 'player-1',
        name: 'Speler',
        teamId: 'home',
        jerseyNumber: '7',
        isOnCourt: true,
      },
    ]
    props.homeCourtPlayers = props.game.players.filter((player) => player.isOnCourt)

    app = createApp({ render: () => h(ScoringWorkspace, props) })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(document.querySelector('.game-header')?.classList.contains('game-header-sticky')).toBe(true)
    expect(document.querySelector('.court-lineup')).not.toBeNull()
    expect(document.querySelector('.court-lineup-number')?.textContent).toBe('7')
    expect(document.querySelector('.logging-panel')).toBeNull()
    expect(document.querySelector('.lineup-picker')).not.toBeNull()
  })

  it('toggles the game timeline panel', async () => {
    app = createApp({ render: () => h(ScoringWorkspace, workspaceProps()) })
    app.mount(document.body.appendChild(document.createElement('div')))

    const toggle = document.querySelector<HTMLButtonElement>('.timeline-toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector<HTMLElement>('#game-timeline-panel')?.style.display).not.toBe('none')

    toggle.click()
    await nextTick()

    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.content-grid')?.classList).toContain('timeline-hidden')
    expect(document.querySelector<HTMLElement>('#game-timeline-panel')?.style.display).toBe('none')
  })
})
