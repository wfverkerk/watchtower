// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import AdminPage from './AdminPage.vue'
import {
  closeAdminMatch,
  loadAdminClubChanges,
  loadAdminClubs,
  loadAdminLocationPolicy,
  loadAdminMatches,
  loadAdminUsageDashboard,
  saveAdminLocationPolicy,
  saveAdminUserDefaults,
  updateAdminClub,
} from '../services/admin'

vi.mock('../services/admin', () => ({
  loadAdminMatches: vi.fn(),
  loadAdminClubs: vi.fn(),
  loadAdminClubChanges: vi.fn(async () => ({
    season: '2026/27',
    added: [],
    missingThisSeason: [],
  })),
  closeAdminMatch: vi.fn(),
  updateAdminClub: vi.fn(),
  loadAdminLocationPolicy: vi.fn(async () => ({ enabled: true, maxDistanceMetres: 100 })),
  saveAdminLocationPolicy: vi.fn(async (_password, policy) => policy),
  loadAdminUsageDashboard: vi.fn(async () => ({
    days: 30,
    eventCount: 12,
    installationCount: 3,
    sessionCount: 5,
    topEvents: [],
    topScreens: [],
    topActions: [],
    funnels: [],
  })),
  loadAdminUserDefaults: vi.fn(async () => ({ expertMode: false })),
  saveAdminUserDefaults: vi.fn(async (_password, defaults) => defaults),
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
    vi.mocked(loadAdminClubs).mockResolvedValueOnce([])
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
    vi.mocked(loadAdminClubs).mockResolvedValue([])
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

    document.querySelector<HTMLButtonElement>('#admin-tab-permissions')!.click()
    await vi.waitFor(() => expect(document.querySelector('.admin-permissions table')).not.toBeNull())
    expect(document.querySelector('.admin-permissions table')).not.toBeNull()
    expect(document.body.textContent).toContain('Gebruikers en rechten')
    expect(document.body.textContent).toContain('Actieve scorer')
    expect(document.body.textContent).toContain('Vastlopende wedstrijd sluiten')
    expect(document.querySelectorAll('.admin-permissions tbody tr')).toHaveLength(7)

    document.querySelector<HTMLButtonElement>('#admin-tab-matches')!.click()
    await vi.waitFor(() => expect(document.querySelector('.admin-match')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.admin-danger')!.click()

    await vi.waitFor(() => expect(closeAdminMatch).toHaveBeenCalledWith('match-1', 'correct-password'))
    await vi.waitFor(() => expect(document.querySelector('.admin-match')).toBeNull())
    expect(document.body.textContent).toContain('is afgesloten.')
  })

  it('updates the scorer location restriction and distance', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([])
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('#admin-tab-settings')).not.toBeNull())
    expect(document.querySelector('#admin-location-title')).toBeNull()
    document.querySelector<HTMLButtonElement>('#admin-tab-settings')!.click()
    await vi.waitFor(() => expect(document.querySelector('#admin-location-title')).not.toBeNull())
    expect(document.querySelectorAll('.admin-setting-row')).toHaveLength(2)
    expect(document.querySelectorAll('.admin-setting-row')[0].textContent).toContain('Maximale afstand')
    const toggle = document.querySelector<HTMLInputElement>('#admin-panel-settings input[type="checkbox"]')!
    expect(toggle.getAttribute('role')).toBe('switch')
    expect(toggle.checked).toBe(true)
    const expertToggle = document.querySelectorAll<HTMLInputElement>('#admin-panel-settings input[type="checkbox"]')[1]
    expect(expertToggle.getAttribute('role')).toBe('switch')
    expect(expertToggle.checked).toBe(false)
    expertToggle.click()

    const distance = document.querySelector<HTMLInputElement>('input[type="number"]')!
    distance.value = '250'
    distance.dispatchEvent(new Event('input'))
    const form = document.querySelector<HTMLFormElement>('#admin-panel-settings form')!
    form.dispatchEvent(new Event('submit', { cancelable: true }))

    await vi.waitFor(() =>
      expect(saveAdminLocationPolicy).toHaveBeenCalledWith('correct-password', {
        enabled: true,
        maxDistanceMetres: 250,
      }),
    )
    expect(saveAdminUserDefaults).toHaveBeenCalledWith('correct-password', { expertMode: true })
    await vi.waitFor(() => expect(document.body.textContent).toContain('maximaal 250 meter'))
  })

  it('shows app usage analytics behind the admin password', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([])
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('#admin-tab-usage')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('#admin-tab-usage')!.click()

    await vi.waitFor(() => expect(loadAdminUsageDashboard).toHaveBeenCalledWith('correct-password', 30))
    expect(document.querySelector('.usage-analytics-card')?.textContent).toContain('12')
  })

  it('keeps the admin page visible when the settings endpoint is not deployed yet', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([])
    vi.mocked(loadAdminLocationPolicy).mockRejectedValueOnce(new Error('Invalid action.'))
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))

    await vi.waitFor(() => expect(document.querySelector('#admin-tab-settings')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('#admin-tab-settings')!.click()
    await vi.waitFor(() => expect(document.querySelector('#admin-location-title')).not.toBeNull())
    expect(document.body.textContent).toContain('instellingen niet')
    expect(document.querySelector('input[type="password"]')).toBeNull()
  })

  it('searches clubs and saves a pretty name', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([
      { id: 'club-1', name: 'BC Utrecht Cangeroes', prettyName: null, logoFile: 'CANGEROES.png' },
      { id: 'club-2', name: 'BC Apollo', prettyName: 'Apollo', logoFile: null },
    ])
    vi.mocked(updateAdminClub).mockResolvedValue({
      id: 'club-1',
      name: 'BC Utrecht Cangeroes',
      prettyName: 'Cangeroes',
      logoFile: 'CANGEROES.png',
    })

    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('#admin-tab-clubs')).not.toBeNull())
    expect(document.querySelector('.admin-clubs')).toBeNull()
    document
      .querySelector<HTMLButtonElement>('#admin-tab-matches')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.admin-clubs')).not.toBeNull())
    expect(document.querySelector('#admin-tab-clubs')?.getAttribute('aria-selected')).toBe('true')
    expect(document.querySelector('.admin-clubs .team-logo')).not.toBeNull()

    const search = document.querySelector<HTMLInputElement>('input[type="search"]')!
    search.value = 'Utrecht'
    search.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(document.querySelectorAll('.admin-clubs form')).toHaveLength(1))

    const input = document.querySelector<HTMLInputElement>('.admin-clubs form input[type="text"]')!
    expect(input.value).toBe('Utrecht Cangeroes')
    input.value = 'Cangeroes'
    input.dispatchEvent(new Event('input'))
    document
      .querySelector<HTMLFormElement>('.admin-clubs form')!
      .dispatchEvent(new Event('submit', { cancelable: true }))

    await vi.waitFor(() => expect(updateAdminClub).toHaveBeenCalledWith('club-1', 'Cangeroes', 'correct-password'))
    await vi.waitFor(() => expect(document.body.textContent).toContain('is bijgewerkt.'))
  })

  it('shows clubs that were added to or are missing from the current season', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([])
    vi.mocked(loadAdminClubChanges).mockResolvedValue({
      season: '2026/27',
      added: [{ name: 'Nieuwe Club', sourceLogoUrl: 'https://example.test/nieuw.png', logoFile: null }],
      missingThisSeason: [{ name: 'Oude Club', sourceLogoUrl: null, logoFile: 'OUDE.png' }],
    })
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('#admin-tab-clubs')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('#admin-tab-clubs')!.click()

    await vi.waitFor(() => expect(document.querySelector('.admin-club-changes')).not.toBeNull())
    expect(document.querySelector('.admin-club-changes')?.textContent).toContain('Nieuwe Club')
    expect(document.querySelector('.admin-club-changes')?.textContent).toContain('Oude Club')
    expect(document.querySelector('.admin-club-changes')?.textContent).toContain('FOYS-logo')
  })

  it('filters clubs with pretty names and resets one to the full name', async () => {
    vi.mocked(loadAdminMatches).mockResolvedValue([])
    vi.mocked(loadAdminClubs).mockResolvedValue([
      { id: 'club-1', name: 'BC Utrecht Cangeroes', prettyName: null, logoFile: 'CANGEROES.png' },
      { id: 'club-2', name: 'BC Apollo', prettyName: 'Apollo', logoFile: null },
    ])
    vi.mocked(updateAdminClub).mockResolvedValue({
      id: 'club-2',
      name: 'BC Apollo',
      prettyName: null,
      logoFile: null,
    })
    app = createApp(AdminPage)
    app.mount(document.body.appendChild(document.createElement('div')))

    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!
    password.value = 'correct-password'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(document.querySelector('#admin-tab-clubs')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('#admin-tab-clubs')!.click()
    await vi.waitFor(() => expect(document.querySelectorAll('.admin-clubs form')).toHaveLength(2))

    const filter = document.querySelector<HTMLInputElement>('#admin-panel-clubs input[type="checkbox"]')!
    filter.checked = true
    filter.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(document.querySelectorAll('.admin-clubs form')).toHaveLength(1))
    expect(document.querySelector('.admin-clubs form')?.textContent).toContain('BC Apollo')

    document.querySelector<HTMLButtonElement>('.admin-club-reset')!.click()
    await vi.waitFor(() => expect(updateAdminClub).toHaveBeenCalledWith('club-2', '', 'correct-password'))
    await vi.waitFor(() => expect(document.querySelectorAll('.admin-clubs form')).toHaveLength(0))
  })
})
