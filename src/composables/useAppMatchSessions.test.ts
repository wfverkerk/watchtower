// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref, type App } from 'vue'
import { createInitialGameState } from '../domain/game'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchLink } from '../services/matchEventLog'
import type { UserProfile } from '../services/userProfile'
import { useAppMatchSessions } from './useAppMatchSessions'

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function profile(): UserProfile {
  return { name: 'Jamie', description: '', locale: 'nl', keepScreenAwake: true, expertMode: false }
}

function mount(overrides: Partial<Parameters<typeof useAppMatchSessions>[0]> = {}) {
  const game = reactive(createInitialGameState())
  const matchLink = ref<MatchLink | null>(null)
  const teamPlayers = ref(game.players)
  const userProfile = ref<UserProfile | null>(profile())
  const hasCurrentGame = ref(false)
  const pageError = ref('')
  const matchSyncError = ref('')
  const homeOpen = ref(true)
  const joinSharedMatch = vi.fn(async () => true)
  const openRosterEditor = vi.fn()
  let sessions!: ReturnType<typeof useAppMatchSessions>
  app = createApp({
    setup() {
      sessions = useAppMatchSessions({
        game,
        matchLink,
        teamPlayers,
        userProfile,
        hasCurrentGame,
        pageError,
        matchSyncError,
        homeOpen,
        joinSharedMatch,
        openRosterEditor,
        ...overrides,
      })
      return () => h('div')
    },
  })
  app.mount(document.body.appendChild(document.createElement('div')))
  return {
    sessions,
    game,
    matchLink,
    teamPlayers,
    userProfile,
    hasCurrentGame,
    pageError,
    matchSyncError,
    homeOpen,
    joinSharedMatch,
    openRosterEditor,
  }
}

describe('app match sessions', () => {
  it('loads a shared snapshot immediately and reloads it after an online event', async () => {
    const loaded = createInitialGameState('en')
    loaded.period = 2
    const load = vi.fn(async () => loaded)
    const state = mount({ load })
    state.matchLink.value = { matchId: 'match-1', trackerId: 'tracker', displayName: 'Jamie' }
    await vi.waitFor(() => expect(state.sessions.sharedInitialGame.value?.period).toBe(2))
    window.dispatchEvent(new Event('online'))
    await nextTick()
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  })

  it('clears stale snapshots and preserves load errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const load = vi.fn(async () => {
      throw new Error('offline')
    })
    const state = mount({ load })
    state.matchLink.value = { matchId: 'match-1', trackerId: 'tracker', displayName: 'Jamie' }
    await vi.waitFor(() => expect(state.sessions.sharedInitialError.value).toBe('offline'))
    state.matchLink.value = null
    await nextTick()
    expect(state.sessions.sharedInitialGame.value).toBeNull()
    expect(state.sessions.sharedInitialError.value).toBe('')
  })

  it('joins with profile gating, applies scheduled clubs and opens an empty roster', async () => {
    const state = mount()
    state.teamPlayers.value = []
    const scheduled = {
      id: 'game',
      kind: 'program',
      homeClub: 'Home Club',
      awayClub: 'Away Club',
    } as ScheduleGame
    await state.sessions.joinSession('match-1', 'home', scheduled)
    expect(state.joinSharedMatch).toHaveBeenCalledWith('match-1', 'Jamie', 'home')
    expect(state.game.teams.map((team) => team.club)).toEqual(['Home Club', 'Away Club'])
    expect(state.homeOpen.value).toBe(false)
    expect(state.openRosterEditor).toHaveBeenCalledOnce()

    state.userProfile.value = null
    await state.sessions.joinSession('match-2')
    expect(state.joinSharedMatch).toHaveBeenCalledTimes(1)
  })
})
