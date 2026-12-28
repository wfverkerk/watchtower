import { computed, ref, watch, type Ref } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import type { UserProfile } from '../services/userProfile'
import { trackUsage } from '../services/usageAnalytics'

type ScheduleView = 'upcoming' | 'history'
type ThankYouTeams = { teams: { id: string; name: string; club?: string; points: number }[]; practice: boolean }

interface AppNavigationOptions {
  userProfile: Readonly<Ref<UserProfile | null>>
  userProfileOpen: Readonly<Ref<boolean>>
  hasCurrentGame: Readonly<Ref<boolean>>
  getThankYouTeams: () => ThankYouTeams['teams']
  openTeamSetup: () => void
  cancelTeamSetup: (force?: boolean) => void
  clearPageError: () => void
  scrollToTop?: () => void
  track?: typeof trackUsage
}

export function useAppNavigation({
  userProfile,
  userProfileOpen,
  hasCurrentGame,
  getThankYouTeams,
  openTeamSetup,
  cancelTeamSetup,
  clearPageError,
  scrollToTop = () => window.scrollTo(0, 0),
  track = trackUsage,
}: AppNavigationOptions) {
  const viewerMatchId = ref<string | null>(null)
  const rosterEditing = ref(false)
  const statisticsOpen = ref(false)
  const matchStatistics = ref<{ game: ScheduleGame; session: MatchSession } | null>(null)
  const practiceOpen = ref(false)
  const homeOpen = ref(true)
  const scheduleView = ref<ScheduleView>('upcoming')
  const practiceSetup = ref(false)
  const thankYou = ref<ThankYouTeams | null>(null)

  function openStatistics() {
    track('screen_view', { screen: 'team_statistics' })
    homeOpen.value = true
    matchStatistics.value = null
    practiceOpen.value = false
    viewerMatchId.value = null
    statisticsOpen.value = true
  }

  function openSchedule(view: ScheduleView) {
    scheduleView.value = view
    homeOpen.value = true
    statisticsOpen.value = false
    matchStatistics.value = null
    practiceOpen.value = false
    viewerMatchId.value = null
  }

  function openMatchStatistics(game: ScheduleGame, session: MatchSession) {
    track('screen_view', { screen: 'match_statistics' })
    statisticsOpen.value = false
    practiceOpen.value = false
    viewerMatchId.value = null
    matchStatistics.value = { game, session }
  }

  function openPracticePage() {
    track('screen_view', { screen: 'practice' })
    matchStatistics.value = null
    statisticsOpen.value = false
    practiceOpen.value = true
  }

  function startPractice() {
    practiceOpen.value = false
    if (hasCurrentGame.value) return
    clearPageError()
    practiceSetup.value = true
    openTeamSetup()
    homeOpen.value = false
  }

  function cancelSetup() {
    if (!practiceSetup.value) {
      cancelTeamSetup()
      return
    }
    practiceSetup.value = false
    cancelTeamSetup(true)
    homeOpen.value = true
  }

  watch(homeOpen, (open) => {
    if (open && practiceSetup.value) {
      practiceSetup.value = false
      cancelTeamSetup(true)
    }
  })

  function showThankYou(practice: boolean) {
    thankYou.value = { teams: getThankYouTeams(), practice }
  }

  function closeThankYou() {
    const practice = thankYou.value?.practice ?? false
    thankYou.value = null
    statisticsOpen.value = false
    homeOpen.value = true
    practiceOpen.value = practice
  }

  function openRosterEditor() {
    rosterEditing.value = true
    scrollToTop()
  }

  const activeNavigationTab = computed<'upcoming' | 'history' | 'statistics'>(() => {
    if (statisticsOpen.value) return 'statistics'
    if (matchStatistics.value) return 'history'
    return scheduleView.value
  })
  const navigationVisible = computed(
    () =>
      !!userProfile.value &&
      !userProfileOpen.value &&
      !thankYou.value &&
      !rosterEditing.value &&
      (homeOpen.value || statisticsOpen.value || !!matchStatistics.value),
  )
  const scheduleLandingVisible = computed(
    () =>
      homeOpen.value &&
      !!userProfile.value &&
      !userProfileOpen.value &&
      !statisticsOpen.value &&
      !practiceOpen.value &&
      !viewerMatchId.value &&
      !matchStatistics.value,
  )

  return {
    viewerMatchId,
    rosterEditing,
    statisticsOpen,
    matchStatistics,
    practiceOpen,
    homeOpen,
    scheduleView,
    practiceSetup,
    thankYou,
    openStatistics,
    openSchedule,
    openMatchStatistics,
    openPracticePage,
    startPractice,
    cancelSetup,
    showThankYou,
    closeThankYou,
    openRosterEditor,
    activeNavigationTab,
    navigationVisible,
    scheduleLandingVisible,
  }
}
