// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import LineupDialog from './LineupDialog.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('lineup dialog', () => {
  it('uses a responsive sheet with fixed lineup actions', () => {
    const cancel = vi.fn()
    const save = vi.fn()
    app = createApp({
      render: () => h(LineupDialog, {
        teamName: 'X12-1',
        players: [
          { id: 'p1', name: 'Anna', teamId: 'home', jerseyNumber: '4', isOnCourt: true },
          { id: 'p2', name: 'Bob', teamId: 'home', jerseyNumber: '5', isOnCourt: true },
        ],
        selectedPlayerIds: ['p1', 'p2'],
        periodLabel: 'Q2',
        error: '',
        playerFouls: {},
        onCancel: cancel,
        onSave: save,
      }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(document.querySelector('.responsive-sheet-dialog')).not.toBeNull()
    expect(document.querySelector('.responsive-sheet-header')?.textContent).toContain('X12-1')
    expect(document.querySelector('.responsive-sheet-header')?.textContent).toContain('OPSTELLING')
    const footerButtons = [...document.querySelectorAll<HTMLButtonElement>('.responsive-sheet-footer button')]
    expect(footerButtons).toHaveLength(2)
    footerButtons[1].click()
    expect(save).toHaveBeenCalledOnce()
  })
})
