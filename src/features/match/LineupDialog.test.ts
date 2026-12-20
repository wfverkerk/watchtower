// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import LineupDialog from './LineupDialog.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('lineup dialog', () => {
  it('uses a responsive sheet with fixed lineup actions', async () => {
    const selected = ref(['p1'])
    const cancel = vi.fn()
    const save = vi.fn()
    app = createApp({
      render: () =>
        h(LineupDialog, {
          teamName: 'X12-1',
          players: [
            { id: 'p1', name: 'Anna', teamId: 'home', jerseyNumber: '4', isOnCourt: true },
            { id: 'p2', name: 'Bob', teamId: 'home', jerseyNumber: '5', isOnCourt: true },
          ],
          selectedPlayerIds: selected.value,
          periodLabel: 'Q2',
          error: '',
          playerFouls: {},
          onCancel: cancel,
          onSave: save,
          onToggle: (playerId: string) => {
            selected.value = selected.value.includes(playerId)
              ? selected.value.filter((id) => id !== playerId)
              : [...selected.value, playerId]
          },
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.getAttribute('aria-label')).toBe('Opstelling – Q2')
    const footerButtons = [...document.querySelectorAll<HTMLButtonElement>('.responsive-sheet-footer button')]
    expect(footerButtons).toHaveLength(2)
    expect(footerButtons[1].disabled).toBe(true)

    const bob = [...document.querySelectorAll<HTMLButtonElement>('.lineup-player-grid button')].find((button) =>
      button.textContent?.includes('Bob'),
    )!
    bob.click()
    expect(selected.value).toEqual(['p1', 'p2'])
    await nextTick()
    expect(footerButtons[1].disabled).toBe(false)
    footerButtons[0].click()
    expect(cancel).toHaveBeenCalledOnce()
    footerButtons[1].click()
    expect(save).toHaveBeenCalledOnce()
  })
})
