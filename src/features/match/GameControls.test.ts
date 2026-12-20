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
  it('keeps steal available in expert mode', () => {
    const addAction = vi.fn()
    app = createApp({
      render: () => h(GameControls, {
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

    const steal = [...document.querySelectorAll<HTMLButtonElement>('.recovery-actions button')]
      .find((button) => button.textContent?.includes('STL'))
    expect(steal).toBeDefined()
    steal!.click()
    expect(addAction).toHaveBeenCalledWith('steal')
  })
})
