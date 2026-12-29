// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createApp, h } from 'vue'
import AppIconButton from './AppIconButton.vue'

describe('icon action button', () => {
  it('uses submit behavior and primary styling when requested', () => {
    const root = document.createElement('div')
    const app = createApp({
      render: () => h(AppIconButton, { type: 'submit', variant: 'primary', title: 'Opslaan' }, () => 'Icoon'),
    })
    app.mount(root)

    const button = root.querySelector('button')!
    expect(button.type).toBe('submit')
    expect(button.title).toBe('Opslaan')
    expect(button.className).toContain('bg-orange')
    app.unmount()
  })

  it('shares the scorer icon styling through a dedicated variant', () => {
    const root = document.createElement('div')
    const app = createApp({
      render: () => h(AppIconButton, { variant: 'scoring' }, () => '›'),
    })
    app.mount(root)

    expect(root.querySelector('button')?.classList).toContain('scoring-icon-action')
    expect(root.querySelector('button')?.classList).toContain('bg-[#34272f]')
    app.unmount()
  })
})
