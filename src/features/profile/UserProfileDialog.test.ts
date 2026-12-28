// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import type { UserProfile } from '../../services/userProfile'
import UserProfileDialog from './UserProfileDialog.vue'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('profile settings', () => {
  it('shows the current build in settings but not during onboarding', async () => {
    const profile = ref<UserProfile | null>(null)
    app = createApp({
      render: () =>
        h(UserProfileDialog, {
          profile: profile.value,
          error: '',
          connection: 'online',
          connectionLabel: 'Verbonden met de online database',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    expect(document.querySelector('.profile-build-id')).toBeNull()
    expect(document.querySelectorAll<HTMLInputElement>('input[type="text"]')).toHaveLength(1)
    expect(document.body.textContent).not.toContain('Omschrijving')
    profile.value = { name: 'Jamie', locale: 'nl', keepScreenAwake: true, expertMode: false }
    await nextTick()
    expect(document.querySelector('.profile-build-id')?.textContent).toBe(`Build: ${__BUILD_ID__}`)
    expect(document.querySelector('input[name="profile-theme"]')).toBeNull()
  })

  it('presents expert mode as a radio choice like the other profile preferences', async () => {
    const save = vi.fn()
    app = createApp({
      render: () =>
        h(UserProfileDialog, {
          profile: { name: 'Jamie', locale: 'nl', keepScreenAwake: true, expertMode: false },
          error: '',
          connection: 'online',
          connectionLabel: 'Verbonden met de online database',
          onSave: save,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="profile-expert-mode"]')]
    expect(radios).toHaveLength(2)
    expect(radios[0].checked).toBe(true)
    expect(radios.map((radio) => radio.parentElement?.textContent?.trim())).toEqual(['Normaal', 'Expert'])
    expect(document.querySelector('input[type="checkbox"][value]')).toBeNull()

    radios[1].click()
    document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ expertMode: true }))
  })

  it('uses the server default during onboarding without overwriting a user choice', async () => {
    const defaultExpertMode = ref(false)
    app = createApp({
      render: () =>
        h(UserProfileDialog, {
          profile: null,
          defaultExpertMode: defaultExpertMode.value,
          error: '',
          connection: 'online',
          connectionLabel: 'Verbonden',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    defaultExpertMode.value = true
    await nextTick()
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="profile-expert-mode"]')]
    expect(radios[1].checked).toBe(true)

    radios[0].click()
    defaultExpertMode.value = false
    await nextTick()
    expect(radios[0].checked).toBe(true)
  })

  it('shows the full database connection status in profile settings', () => {
    app = createApp({
      render: () =>
        h(UserProfileDialog, {
          profile: { name: 'Jamie', locale: 'nl', keepScreenAwake: true, expertMode: false },
          error: '',
          connection: 'offline',
          connectionLabel: 'Geen verbinding met de online database',
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const status = document.querySelector('.profile-connection-status')
    expect(status?.textContent).toContain('Geen verbinding met de online database')
    expect(status?.querySelector('[aria-hidden="true"]')?.className).toContain('!bg-[#c65a51]')
  })
})
