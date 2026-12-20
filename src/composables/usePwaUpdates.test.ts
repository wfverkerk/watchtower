// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, ref, type App } from 'vue'
import type { RegisterSWOptions } from 'virtual:pwa-register'
import { usePwaUpdates } from './usePwaUpdates'

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function mount(blocked = ref(false), overrides: Parameters<typeof usePwaUpdates>[1] = {}) {
  let updates!: ReturnType<typeof usePwaUpdates>
  app = createApp({
    setup() {
      updates = usePwaUpdates(blocked, overrides)
      return () => h('div')
    },
  })
  app.mount(document.body.appendChild(document.createElement('div')))
  return updates
}

describe('PWA updates', () => {
  it('does not register outside production', () => {
    const register = vi.fn()
    mount(ref(false), { production: false, register })
    expect(register).not.toHaveBeenCalled()
  })

  it('reports unsupported service workers during production startup', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const register = vi.fn()
    const updates = mount(ref(false), {
      production: true,
      register,
      serviceWorkerSupported: () => false,
    })
    expect(updates.offlineSetupError.value).toBe(true)
    expect(register).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledWith('Service workers are unavailable; offline startup cannot be prepared.')
  })

  it('runs update callbacks and reloads only when the game is not blocking', async () => {
    let callbacks: RegisterSWOptions | undefined
    const serviceWorkerUpdate = vi.fn(async () => {})
    const reload = vi.fn()
    const blocked = ref(false)
    const updates = mount(blocked, {
      production: true,
      register: vi.fn((options) => {
        callbacks = options
        return serviceWorkerUpdate
      }),
      reload,
      serviceWorkerSupported: () => true,
    })

    callbacks?.onNeedRefresh?.()
    expect(updates.updateAvailable.value).toBe(true)
    await updates.updateApp()
    expect(serviceWorkerUpdate).toHaveBeenCalledWith(true)
    callbacks?.onNeedReload?.()
    expect(reload).toHaveBeenCalledOnce()

    blocked.value = true
    await updates.updateApp()
    expect(serviceWorkerUpdate).toHaveBeenCalledTimes(1)
  })

  it('surfaces registration, installation and update failures', async () => {
    let callbacks: RegisterSWOptions | undefined
    const updateError = new Error('update failed')
    const serviceWorkerUpdate = vi.fn(async () => {
      throw updateError
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const updates = mount(ref(false), {
      production: true,
      register: vi.fn((options) => {
        callbacks = options
        return serviceWorkerUpdate
      }),
      serviceWorkerSupported: () => true,
    })

    callbacks?.onRegisterError?.(new Error('register failed'))
    expect(updates.offlineSetupError.value).toBe(true)
    callbacks?.onOfflineReady?.()
    expect(updates.offlineSetupError.value).toBe(false)
    await updates.updateApp()
    expect(updates.offlineSetupError.value).toBe(true)
    expect(error).toHaveBeenCalledWith('Failed to update the offline app.', updateError)
  })
})
