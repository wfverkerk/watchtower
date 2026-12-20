// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import AppTabBar from './AppTabBar.vue'

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

describe('app tab bar', () => {
  it('marks the active tab and emits the matching navigation events', () => {
    const openSchedule = vi.fn()
    const openStatistics = vi.fn()
    app = createApp({
      render: () =>
        h(AppTabBar, {
          activeTab: 'history',
          onOpenSchedule: openSchedule,
          onOpenStatistics: openStatistics,
        }),
    })
    app.mount(document.body.appendChild(document.createElement('div')))

    const tabs = [...document.querySelectorAll<HTMLButtonElement>('.app-tab-bar-item')]
    expect(tabs[1].classList.contains('is-active')).toBe(true)
    expect(tabs[1].getAttribute('aria-current')).toBe('page')
    expect(tabs[0].hasAttribute('aria-current')).toBe(false)

    tabs[0].click()
    tabs[1].click()
    tabs[2].click()
    expect(openSchedule).toHaveBeenNthCalledWith(1, 'upcoming')
    expect(openSchedule).toHaveBeenNthCalledWith(2, 'history')
    expect(openStatistics).toHaveBeenCalledOnce()
    expect(document.querySelector('.basketball-tab-mark')).not.toBeNull()
  })
})
