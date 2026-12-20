import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import type { UserProfile } from '../services/userProfile'
import { useAppNavigation } from './useAppNavigation'

afterEach(() => vi.restoreAllMocks())

function profile(): UserProfile {
  return { name: 'Jamie', description: '', locale: 'nl', keepScreenAwake: true, expertMode: false }
}

function setup(hasCurrentGame = false) {
  const openTeamSetup = vi.fn()
  const cancelTeamSetup = vi.fn()
  const clearPageError = vi.fn()
  const track = vi.fn()
  const scrollToTop = vi.fn()
  const userProfile = ref<UserProfile | null>(profile())
  const userProfileOpen = ref(false)
  const navigation = useAppNavigation({
    userProfile,
    userProfileOpen,
    hasCurrentGame: ref(hasCurrentGame),
    getThankYouTeams: () => [{ id: 'home', name: 'Home', points: 3 }],
    openTeamSetup,
    cancelTeamSetup,
    clearPageError,
    track,
    scrollToTop,
  })
  return {
    navigation,
    userProfile,
    userProfileOpen,
    openTeamSetup,
    cancelTeamSetup,
    clearPageError,
    track,
    scrollToTop,
  }
}

describe('app navigation', () => {
  it('switches between schedule, statistics, history details and viewer state', () => {
    const { navigation, track } = setup()
    const game = { id: 'game' } as ScheduleGame
    const session = { id: 'session' } as MatchSession

    navigation.openSchedule('history')
    expect(navigation.scheduleView.value).toBe('history')
    expect(navigation.activeNavigationTab.value).toBe('history')
    navigation.openStatistics()
    expect(navigation.statisticsOpen.value).toBe(true)
    expect(navigation.activeNavigationTab.value).toBe('statistics')
    navigation.openMatchStatistics(game, session)
    expect(navigation.matchStatistics.value).toEqual({ game, session })
    navigation.openSchedule('upcoming')
    expect(navigation.matchStatistics.value).toBeNull()
    navigation.openPracticePage()
    expect(navigation.practiceOpen.value).toBe(true)
    expect(track).toHaveBeenCalledWith('screen_view', { screen: 'practice' })
  })

  it('controls practice setup cancellation and blocks setup during a current game', async () => {
    const blocked = setup(true)
    blocked.navigation.openPracticePage()
    blocked.navigation.startPractice()
    expect(blocked.openTeamSetup).not.toHaveBeenCalled()
    expect(blocked.navigation.practiceOpen.value).toBe(false)

    const allowed = setup(false)
    allowed.navigation.startPractice()
    expect(allowed.openTeamSetup).toHaveBeenCalledOnce()
    expect(allowed.clearPageError).toHaveBeenCalledOnce()
    expect(allowed.navigation.practiceSetup.value).toBe(true)
    await nextTick()
    allowed.navigation.homeOpen.value = true
    await nextTick()
    expect(allowed.cancelTeamSetup).toHaveBeenCalledWith(true)
    expect(allowed.navigation.practiceSetup.value).toBe(false)
  })

  it('routes thank-you completion and visibility consistently', () => {
    const { navigation, userProfileOpen, scrollToTop } = setup()
    navigation.showThankYou(true)
    expect(navigation.navigationVisible.value).toBe(false)
    navigation.closeThankYou()
    expect(navigation.homeOpen.value).toBe(true)
    expect(navigation.practiceOpen.value).toBe(true)
    userProfileOpen.value = true
    expect(navigation.scheduleLandingVisible.value).toBe(false)
    navigation.openRosterEditor()
    expect(scrollToTop).toHaveBeenCalledOnce()
  })
})
