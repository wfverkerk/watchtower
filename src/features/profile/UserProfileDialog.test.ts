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
      render: () => h(UserProfileDialog, { profile: profile.value, teams: [], error: '', theme: 'light' }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))
    expect(document.querySelector('.profile-build-id')).toBeNull()
    profile.value = { name: 'Jamie', description: '', locale: 'nl', keepScreenAwake: true, expertMode: false }
    await nextTick()
    expect(document.querySelector('.profile-build-id')?.textContent).toBe(`Build: ${__BUILD_ID__}`)
  })

  it('presents expert mode as a radio choice like the other profile preferences', async () => {
    const save = vi.fn()
    app = createApp({
      render: () => h(UserProfileDialog, {
        profile: { name: 'Jamie', description: '', locale: 'nl', keepScreenAwake: true, expertMode: false },
        teams: [], error: '', theme: 'light', onSave: save,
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
})
