// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import AdminPage from './AdminPage.vue'
import { closeAdminMatch, loadAdminMatches } from '../services/admin'

vi.mock('../services/admin', () => ({
  loadAdminMatches: vi.fn(),
  closeAdminMatch: vi.fn(),
}))

const match = {
  id: 'match-1',
  startsAt: '2026-12-20T17:00:00.000Z',
  createdAt: '2026-12-20T16:45:00.000Z',
  status: 'live' as const,
  startedBy: 'Willem',
  teams: [
    { id: 'home', name: 'Zoebas', color: '#000' },
    { id: 'away', name: 'Landslake', color: '#fff' },
  ],
  homeScore: 42,
  awayScore: 38,
  openEvents: [
    {
      id: 'event-1',
      actionId: 'action-1',
      actionType: 'score',
      trackerName: 'Scorer',
      occurredAt: '2026-12-20T17:02:00.000Z',
      teamName: 'Zoebas',
      value: 2,
    },
  ],
}

let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('admin page', () => {
  it('keeps matches hidden until the password is accepted', async () => {
    vi.mocked(loadAdminMatches).mockRejectedValueOnce(new Error('Invalid admin password.'))
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'incorrect-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))

    await vi.waitFor(() => expect(document.body.textContent).toContain('Invalid admin password.'))
    expect(document.querySelector('.admin-match')).toBeNull()
  })

  it('lists and closes an active match', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([match])
    vi.mocked(closeAdminMatch).mockResolvedValue()
    window.confirm = vi.fn(() => true)
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('.admin-match')).not.toBeNull())

    expect(document.body.textContent).toContain('Zoebas')
    expect(document.body.textContent).toContain('42 – 38')
    expect(document.body.textContent).toContain('Gestart door')
    expect(document.body.textContent).toContain('Willem')
    expect(document.body.textContent).toContain('1 open event')
    expect(document.querySelector('.admin-permissions table')).not.toBeNull()
    expect(document.body.textContent).toContain('Gebruikers en rechten')
    expect(document.body.textContent).toContain('Actieve scorer')
    expect(document.body.textContent).toContain('Vastlopende wedstrijd sluiten')
    expect(document.querySelectorAll('.admin-permissions tbody tr')).toHaveLength(7)
    document.querySelector<HTMLButtonElement>('.admin-danger')!.click()

    await vi.waitFor(() => expect(closeAdminMatch).toHaveBeenCalledWith('match-1', 'correct-password'))
    await vi.waitFor(() => expect(document.querySelector('.admin-match')).toBeNull())
    expect(document.body.textContent).toContain('is afgesloten.')
  })
})
