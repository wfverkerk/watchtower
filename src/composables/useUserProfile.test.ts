// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, ref, type App } from 'vue'
import type { UserProfile } from '../services/userProfile'
import { useUserProfile } from './useUserProfile'

const profile: UserProfile = {
  name: 'Jamie',
  description: '',
  locale: 'nl',
  keepScreenAwake: true,
  expertMode: false,
}
let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function mount(locale = ref<'nl' | 'en'>('en'), overrides: Parameters<typeof useUserProfile>[2] = {}) {
  let state!: ReturnType<typeof useUserProfile>
  const t = (key: string) => key
  app = createApp({
    setup() {
      state = useUserProfile(locale, t, overrides)
      return () => h('div')
    },
  })
  app.mount(document.body.appendChild(document.createElement('div')))
  return { state, locale }
}

describe('user profile state', () => {
  it('loads a saved profile and synchronizes its locale and document metadata', () => {
    const description = document.head.appendChild(document.createElement('meta'))
    description.name = 'description'
    const { state, locale } = mount(ref('en'), { load: () => profile })

    expect(state.userProfile.value).toEqual(profile)
    expect(state.userProfileOpen.value).toBe(false)
    expect(locale.value).toBe('nl')
    expect(document.documentElement.lang).toBe('nl')
    expect(document.title).toBe('app.title')
    expect(description.content).toBe('app.metaDescription')
    description.remove()
  })

  it('opens the profile dialog for missing or invalid persisted data', () => {
    const missing = mount(ref('en'), { load: () => null })
    expect(missing.state.userProfileOpen.value).toBe(true)
    app?.unmount()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    const invalid = mount(ref('en'), {
      load: () => {
        throw new Error('invalid')
      },
    })
    expect(invalid.state.userProfileOpen.value).toBe(true)
    expect(invalid.state.userProfileError.value).toBe('errors.loadUserProfile')
  })

  it('persists saves, previews locale changes and restores the saved locale on cancel', () => {
    const persist = vi.fn()
    const persistLocale = vi.fn()
    const { state, locale } = mount(ref('en'), { load: () => profile, persist, persistLocale })
    const saved = { ...profile, name: 'Alex', locale: 'en' as const }

    state.userProfileOpen.value = true
    state.previewProfileLocale('en')
    expect(locale.value).toBe('en')
    state.cancelUserProfileEdit()
    expect(locale.value).toBe('nl')
    state.saveUserPreferences(saved)
    expect(persistLocale).toHaveBeenCalledWith('en')
    expect(persist).toHaveBeenCalledWith(saved)
    expect(state.userProfile.value).toEqual(saved)
    expect(state.userProfileOpen.value).toBe(false)
  })

  it('reports save and reset failures without reloading', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    const persist = vi.fn(() => {
      throw new Error('save failed')
    })
    const clearDurable = vi.fn(async () => {
      throw new Error('reset failed')
    })
    const { state } = mount(ref('en'), {
      load: () => profile,
      persist,
      clearDurable,
      confirmReset: () => true,
      reload,
      resetStorage: vi.fn(),
    })

    state.saveUserPreferences(profile)
    expect(state.userProfileError.value).toBe('errors.saveUserProfile')
    await state.resetApp()
    expect(state.userProfileError.value).toBe('userProfile.resetError')
    expect(reload).not.toHaveBeenCalled()
  })
})
