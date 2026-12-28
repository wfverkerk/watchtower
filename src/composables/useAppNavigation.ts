import { computed, ref, watch, type Ref } from 'vue'
import type { UserProfile } from '../services/userProfile'
import { trackUsage } from '../services/usageAnalytics'

type ThankYouTeams = { teams: { id: string; name: string; club?: string; points: number }[]; practice: boolean }
type NavigationTab = 'upcoming' | 'statistics'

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
  const statisticsOpen = ref(readNavigationTab() === 'statistics')
  const viewerMatchId = ref<string | null>(null)
  const rosterEditing = ref(false)
  const practiceOpen = ref(false)
  const homeOpen = ref(true)
  const practiceSetup = ref(false)
  const thankYou = ref<ThankYouTeams | null>(null)

  function openStatistics() {
    track('screen_view', { screen: 'team_statistics' })
    homeOpen.value = true
    practiceOpen.value = false
    viewerMatchId.value = null
    statisticsOpen.value = true
  }

  function openSchedule() {
    homeOpen.value = true
    statisticsOpen.value = false
    practiceOpen.value = false
    viewerMatchId.value = null
  }

  function openPracticePage() {
    track('screen_view', { screen: 'practice' })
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
  watch(
    statisticsOpen,
    (open) => {
      writeNavigationTab(open ? 'statistics' : 'upcoming')
    },
    { immediate: true },
  )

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

  const activeNavigationTab = computed<NavigationTab>(() => {
    if (statisticsOpen.value) return 'statistics'
    return 'upcoming'
  })
  const navigationVisible = computed(
    () =>
      !!userProfile.value &&
      !userProfileOpen.value &&
      !thankYou.value &&
      !rosterEditing.value &&
      (homeOpen.value || statisticsOpen.value),
  )
  const scheduleLandingVisible = computed(
    () =>
      homeOpen.value &&
      !!userProfile.value &&
      !userProfileOpen.value &&
      !statisticsOpen.value &&
      !practiceOpen.value &&
      !viewerMatchId.value,
  )

  return {
    viewerMatchId,
    rosterEditing,
    statisticsOpen,
    practiceOpen,
    homeOpen,
    practiceSetup,
    thankYou,
    openStatistics,
    openSchedule,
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

function readNavigationTab(): NavigationTab {
  if (typeof window === 'undefined') return 'upcoming'
  return new URL(window.location.href).searchParams.get('tab') === 'statistics' ? 'statistics' : 'upcoming'
}

function writeNavigationTab(tab: NavigationTab) {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (tab === 'statistics') url.searchParams.set('tab', 'statistics')
  else url.searchParams.delete('tab')
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
}
