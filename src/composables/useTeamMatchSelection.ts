import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { useLocale } from '../i18n/useLocale'
import { reportError } from '../services/logger'
import { getRecommendedMatch, loadZoebasMatches, type ZoebasMatch } from '../services/zoebasMatches'
import type { ZoebasTeam } from '../services/zoebasTeams'
import { devNow } from '../services/devClock'

export function useTeamMatchSelection(options: {
  props: { rosterProfile?: unknown; practice?: boolean; catalogCached?: boolean }
  t: ReturnType<typeof useLocale>['t']
  catalogTeams: () => ZoebasTeam[]
  availableTeams: ComputedRef<ZoebasTeam[]>
  selectedCatalogTeamId: Ref<string>
  manualOpponentName: Ref<string>
  waitForTeamContext: (teamId: string) => Promise<boolean>
}) {
  const { props, t, availableTeams, selectedCatalogTeamId, manualOpponentName } = options
  const matches = ref<ZoebasMatch[]>([])
  const matchLoading = ref(false)
  const matchError = ref('')
  const selectedMatchId = ref('')
  const manualStart = ref('')
  const selectedMatch = computed(() => matches.value.find((match) => match.id === selectedMatchId.value) ?? null)
  const recommendedMatch = computed(() => getRecommendedMatch(matches.value))
  const upcomingMatches = computed(() =>
    matches.value.filter((match) => new Date(`${match.date}T${match.startTime}:00`).getTime() >= devNow()),
  )
  const pastMatches = computed(() =>
    matches.value.filter((match) => new Date(`${match.date}T${match.startTime}:00`).getTime() < devNow()),
  )
  const hasScheduledMatchSelection = computed(
    () =>
      !!selectedMatch.value ||
      (!!manualOpponentName.value.trim() &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(manualStart.value) &&
        Number.isFinite(new Date(manualStart.value).getTime())),
  )

  function selectMatch(match: ZoebasMatch) {
    if (match.status === 'Cancelled') return
    selectedMatchId.value = match.id
    manualOpponentName.value = ''
  }

  function selectManualMatch() {
    selectedMatchId.value = ''
  }

  function formatMatchDate(match: ZoebasMatch) {
    const date = new Date(`${match.date}T${match.startTime}:00`)
    return `${date.toLocaleDateString()} · ${match.startTime}`
  }

  let matchRequest = 0
  watch(
    [selectedCatalogTeamId, options.catalogTeams],
    async ([teamId], previous) => {
      if (props.rosterProfile) return
      const request = ++matchRequest
      matches.value = []
      if (!previous || teamId !== previous[0]) {
        selectedMatchId.value = ''
        manualOpponentName.value = ''
      }
      matchError.value = ''
      matchLoading.value = false
      if (!teamId) return
      const team = availableTeams.value.find((item) => item.id === teamId)
      if (!team) return
      if (props.practice || props.catalogCached || !navigator.onLine || team.id.startsWith('local-')) return
      if (!(await options.waitForTeamContext(teamId)) || request !== matchRequest) return
      matchLoading.value = true
      try {
        const fetchedMatches = await loadZoebasMatches(team.sourceTeamId)
        if (request === matchRequest) matches.value = fetchedMatches
      } catch (error) {
        reportError('Failed to load the Zoebas match schedule.', error)
        if (request === matchRequest) matchError.value = t('errors.loadMatchSchedule')
      } finally {
        if (request === matchRequest) matchLoading.value = false
      }
    },
    { immediate: true },
  )

  return {
    matches,
    matchLoading,
    matchError,
    selectedMatchId,
    manualStart,
    selectedMatch,
    recommendedMatch,
    upcomingMatches,
    pastMatches,
    hasScheduledMatchSelection,
    formatMatchDate,
    selectMatch,
    selectManualMatch,
  }
}
