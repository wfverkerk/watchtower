// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import GameControls from './GameControls.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('game controls', () => {
  it('keeps steal and one generic rebound action available in expert mode', () => {
    const addAction = vi.fn()
    app = createApp({
      render: () =>
        h(GameControls, {
          teamId: 'home',
          teamPlayers: [],
          gameStarted: true,
          canStart: true,
          awaitingFirstPeriod: false,
          expertMode: true,
          mockupLabels: true,
          onAddAction: addAction,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const steal = [...document.querySelectorAll<HTMLButtonElement>('.recovery-actions button')].find((button) =>
      button.textContent?.includes('STL'),
    )
    expect(steal).toBeDefined()
    steal!.click()
    expect(addAction).toHaveBeenCalledWith('steal')
    const rebounds = [...document.querySelectorAll<HTMLButtonElement>('.recovery-actions button')].filter((button) =>
      button.textContent?.includes('REB'),
    )
    expect(rebounds).toHaveLength(1)
    rebounds[0].click()
    expect(addAction).toHaveBeenLastCalledWith('rebound')
  })

  it('places an assist action before the turnover action', () => {
    const addAction = vi.fn()
    app = createApp({
      render: () =>
        h(GameControls, {
          teamId: 'home',
          teamPlayers: [],
          gameStarted: true,
          canStart: true,
          awaitingFirstPeriod: false,
          expertMode: false,
          onAddAction: addAction,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const actions = [...document.querySelectorAll<HTMLButtonElement>('.incident-actions button')]
    expect(actions.map((button) => button.querySelector('.action-icon')?.textContent)).toEqual(['A', 'TO', 'FOUL'])
    expect(actions[0].textContent).toContain('Assist')
    actions[0].click()
    expect(addAction).toHaveBeenCalledWith('assist')
  })

  it('names and emits each opponent-score action distinctly', () => {
    const opponentScore = vi.fn()
    app = createApp({
      render: () =>
        h(GameControls, {
          teamId: 'home',
          teamPlayers: [],
          gameStarted: true,
          canStart: true,
          awaitingFirstPeriod: false,
          expertMode: false,
          onOpponentScore: opponentScore,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const actions = [...document.querySelectorAll<HTMLButtonElement>('.opponent-actions button')]
    expect(actions.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Voeg 1 punt toe voor de tegenstander',
      'Voeg 2 punten toe voor de tegenstander',
      'Voeg 3 punten toe voor de tegenstander',
    ])
    actions[1].click()
    expect(opponentScore).toHaveBeenCalledWith(2)
  })
})
