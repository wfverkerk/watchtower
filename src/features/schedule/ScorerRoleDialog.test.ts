// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import ScorerRoleDialog from './ScorerRoleDialog.vue'

vi.mock('../../services/supabaseClient', () => ({ getSupabaseClient: () => null }))

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('scorer role dialog', () => {
  it('shows club names and agenda logos in both role steps', async () => {
    app = createApp({
      render: () =>
        h(ScorerRoleDialog, {
          homeName: 'MSE-1',
          awayName: 'VSE-1',
          homeClub: 'Monta',
          awayClub: 'Vereniging',
          homeLogoUrl: 'https://cdn.test/monta.png',
          awayLogoUrl: 'https://cdn.test/vereniging.png',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    expect(document.querySelector('.role-teams')?.textContent).toContain('Monta')
    expect(document.querySelector('.role-teams')?.textContent).toContain('Vereniging')
    expect(
      [...document.querySelectorAll<HTMLImageElement>('.role-teams img')].map((image) => image.getAttribute('src')),
    ).toEqual(['https://cdn.test/monta.png', 'https://cdn.test/vereniging.png'])

    document.querySelector<HTMLButtonElement>('.role-option')!.click()
    await vi.waitFor(() => expect(document.querySelector('.join-side-picker')).not.toBeNull())
    expect(document.querySelector('.join-side-picker')?.textContent).toContain('Monta')
    expect(
      [...document.querySelectorAll<HTMLImageElement>('.join-side-picker img')].map((image) =>
        image.getAttribute('src'),
      ),
    ).toEqual(['https://cdn.test/monta.png', 'https://cdn.test/vereniging.png'])
  })
})
