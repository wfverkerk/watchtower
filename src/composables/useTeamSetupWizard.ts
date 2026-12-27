import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useLocale } from '../i18n/useLocale'
import { reportError } from '../services/logger'
import { loadTeamSetupDraft, saveTeamSetupDraft, type TeamProfile, type TeamSetupDraft } from '../services/teamProfiles'
import { trackUsage } from '../services/usageAnalytics'
import type { ZoebasMatch } from '../services/zoebasMatches'
import type { ZoebasTeam } from '../services/zoebasTeams'
import { useOpponentSetup } from './useOpponentSetup'
import { useTeamCatalogSelection } from './useTeamCatalogSelection'
import { useTeamMatchSelection } from './useTeamMatchSelection'

export type TeamSetupDialogProps = {
  profiles: TeamProfile[]
  selectedProfileIds: [string, string]
  catalogTeams: ZoebasTeam[]
  catalogLoading: boolean
  catalogError: string
  catalogCached?: boolean
  localOnly?: boolean
  practice?: boolean
  canCancel: boolean
  error: string
  home?: boolean
  rosterProfile?: TeamProfile
  rosterClub?: string | null
  requireOnCourt?: boolean
}
export type TeamSetupDialogEvents = {
  cancel: []
  save: [
    profiles: TeamProfile[],
    selectedProfileIds: [string, string],
    match: ZoebasMatch | null,
    manualOpponentName: string,
    manualStart: string,
    opponentClub: string,
  ]
  'save-roster': [profile: TeamProfile]
}
export type TeamSetupDialogEmit = {
  (event: 'cancel'): void
  (
    event: 'save',
    profiles: TeamProfile[],
    selectedProfileIds: [string, string],
    match: ZoebasMatch | null,
    manualOpponentName: string,
    manualStart: string,
    opponentClub: string,
  ): void
  (event: 'save-roster', profile: TeamProfile): void
}

export function useTeamSetupWizard(
  props: TeamSetupDialogProps,
  emit: TeamSetupDialogEmit,
  stepContent: ReturnType<typeof ref<HTMLElement | null>>,
) {
  const { t } = useLocale()
  const steps = ['stepTeam', 'stepPlayers', 'stepOpponent'] as const
  const step = ref(props.rosterProfile ? 1 : 0)
  let setupFinished = false
  const trackSetupStep = (index: number) => trackUsage('flow_step', { flow: 'team_setup', step: steps[index] })
  trackSetupStep(step.value)
  onUnmounted(() => {
    if (!setupFinished) trackUsage('flow_dropped', { flow: 'team_setup', step: steps[step.value] })
  })
  watch(step, trackSetupStep)
  const furthestStep = ref(0)
  const draftStorageError = ref('')
  let draftLoadFailed = false
  let restoredDraft: TeamSetupDraft | null = null
  if (!props.rosterProfile) {
    try {
      restoredDraft = loadTeamSetupDraft()
    } catch (error) {
      reportError('Failed to load team setup draft.', error)
      draftStorageError.value = 'errors.loadTeams'
      draftLoadFailed = true
    }
  }
  const draftProfiles = ref(
    (props.rosterProfile ? [props.rosterProfile] : (restoredDraft?.profiles ?? props.profiles)).map((profile) => ({
      ...profile,
      players: profile.players.map((player) => ({
        ...player,
        isParticipating: restoredDraft || props.rosterProfile ? player.isParticipating : !!player.name.trim(),
      })),
    })),
  )
  const selected = ref<[string, string]>(
    props.rosterProfile
      ? [props.rosterProfile.id, props.selectedProfileIds[1]]
      : [...(restoredDraft?.selectedProfileIds ?? props.selectedProfileIds)],
  )
  const selectedCatalogTeamId = ref(
    restoredDraft?.catalogTeamId ||
      (draftProfiles.value.find((profile) => profile.id === selected.value[0])?.catalogTeamId ?? ''),
  )
  const manualOpponentName = ref('')

  const catalog = useTeamCatalogSelection({
    props,
    t,
    draftProfiles,
    selected,
    selectedCatalogTeamId,
    restoredDraft,
  })
  const opponent = useOpponentSetup({ props, t, manualOpponentName })
  const match = useTeamMatchSelection({
    props,
    t,
    catalogTeams: () => props.catalogTeams,
    availableTeams: catalog.availableTeams,
    selectedCatalogTeamId,
    manualOpponentName,
    waitForTeamContext: catalog.waitForTeamContext,
  })
  const participatingPlayers = computed(
    () => catalog.currentProfile.value?.players.filter((player) => player.isParticipating) ?? [],
  )
  const hasMatchSelection = computed(() =>
    props.practice ? !opponent.opponentError.value : match.hasScheduledMatchSelection.value,
  )

  watch(
    [draftProfiles, selected, selectedCatalogTeamId, catalog.jerseyBaselines],
    () => {
      if (props.rosterProfile || !selectedCatalogTeamId.value || draftLoadFailed) return
      try {
        saveTeamSetupDraft({
          profiles: draftProfiles.value,
          selectedProfileIds: selected.value,
          catalogTeamId: selectedCatalogTeamId.value,
          jerseyBaselines: catalog.jerseyBaselines.value,
        })
        draftStorageError.value = ''
      } catch (error) {
        reportError('Failed to save team setup draft.', error)
        draftStorageError.value = 'errors.saveTeams'
      }
    },
    { deep: true },
  )

  function participantError(profile: TeamProfile | undefined) {
    if (!profile?.name.trim()) return t('teamSetup.teamNameRequired')
    const participants = profile.players.filter((player) => player.isParticipating)
    if (participants.length < 2) return t('teamSetup.selectAtLeastFive')
    if (participants.some((player) => !player.name.trim() || !/^\d{1,2}$/.test(player.jerseyNumber))) {
      return t('teamSetup.participantDetailsRequired')
    }
    if (new Set(participants.map((player) => Number(player.jerseyNumber))).size !== participants.length) {
      return t('teamSetup.duplicateNumbers')
    }
    return ''
  }

  const currentStepError = computed(() => {
    if (step.value !== 1) return ''
    const error = participantError(catalog.currentProfile.value ?? undefined)
    if (error) return error
    if (props.requireOnCourt && participatingPlayers.value.filter((player) => player.isOnCourt).length < 2) {
      return t('teamSetup.rosterMinOnCourt')
    }
    return ''
  })
  const validTeam = computed(
    () =>
      (!props.catalogError || selectedCatalogTeamId.value.startsWith('local-')) &&
      !catalog.jerseyLoading.value &&
      !catalog.jerseyError.value &&
      !!catalog.availableTeams.value.find((team) => team.id === selectedCatalogTeamId.value),
  )
  const canAdvance = computed(() => {
    if (props.rosterProfile) return !currentStepError.value
    if (step.value === 0) return validTeam.value
    if (step.value === 1) return validTeam.value && !currentStepError.value
    return hasMatchSelection.value
  })

  async function saveRoster() {
    const profile = catalog.currentProfile.value
    if (!profile || !canAdvance.value) return
    if (!(await catalog.saveJerseys())) return
    setupFinished = true
    trackUsage('flow_completed', { flow: 'team_setup', step: steps[step.value] })
    emit('save-roster', profile)
  }

  function save() {
    if (!canAdvance.value || participantError(catalog.currentProfile.value ?? undefined)) return
    const opponentId = 'watchtower-placeholder-opponent'
    const opponentProfile: TeamProfile = {
      id: opponentId,
      name:
        (props.practice ? opponent.practiceOpponentName.value : manualOpponentName.value.trim()) || t('teamSetup.away'),
      players: props.practice
        ? opponent.enteredOpponentPlayers.value.map((player) => ({
            id: player.id,
            name: player.name.trim(),
            jerseyNumber: player.jerseyNumber,
            isParticipating: true,
            isOnCourt: false,
          }))
        : Array.from({ length: 5 }, (_, index) => ({
            id: `player-${index + 1}`,
            name: `player_${index + 1}`,
            jerseyNumber: String(index + 1),
            isParticipating: true,
            isOnCourt: true,
          })),
    }
    setupFinished = true
    trackUsage('flow_completed', { flow: 'team_setup', step: steps[step.value] })
    emit(
      'save',
      [...draftProfiles.value.filter((profile) => profile.id !== opponentId), opponentProfile],
      [selected.value[0], opponentId],
      props.practice ? null : match.selectedMatch.value,
      props.practice ? opponent.practiceOpponentName.value : manualOpponentName.value.trim(),
      props.practice ? '' : match.manualStart.value,
      props.practice ? manualOpponentName.value.trim() : '',
    )
  }

  function advance() {
    if (!canAdvance.value) return
    if (step.value === steps.length - 1) save()
    else void navigateTo(step.value + 1)
  }

  function canNavigateTo(index: number) {
    return !catalog.jerseySaving.value && (index <= step.value || (index === step.value + 1 && canAdvance.value))
  }

  async function navigateTo(index: number) {
    if (!canNavigateTo(index)) return
    const movingForward = index > step.value
    if (step.value === 1 && index === 2 && !(await catalog.saveJerseys())) return
    step.value = index
    furthestStep.value = Math.max(furthestStep.value, index)
    if (movingForward) {
      await nextTick()
      if (stepContent.value) stepContent.value.scrollTop = 0
      if (props.home) window.scrollTo(0, 0)
    }
  }

  function stepCompleted(index: number) {
    if (index >= furthestStep.value) return false
    if (index === 0) return validTeam.value
    return validTeam.value && !participantError(catalog.currentProfile.value ?? undefined)
  }

  return {
    t,
    steps,
    step,
    stepContent,
    draftStorageError,
    jerseySaving: catalog.jerseySaving,
    jerseyLoading: catalog.jerseyLoading,
    jerseyError: catalog.jerseyError,
    reloadJerseys: catalog.reloadJerseys,
    catalogSections: catalog.catalogSections,
    selectedCatalogTeamId,
    availableTeams: catalog.availableTeams,
    localTeamName: catalog.localTeamName,
    addLocalTeam: catalog.addLocalTeam,
    opponentTeamName: opponent.opponentTeamName,
    opponentTeams: opponent.opponentTeams,
    opponentPlayers: opponent.opponentPlayers,
    enteredOpponentPlayers: opponent.enteredOpponentPlayers,
    opponentError: opponent.opponentError,
    newOpponentPlayer: opponent.newOpponentPlayer,
    manualOpponentName,
    manualStart: match.manualStart,
    matchLoading: match.matchLoading,
    matchError: match.matchError,
    matches: match.matches,
    upcomingMatches: match.upcomingMatches,
    pastMatches: match.pastMatches,
    selectedMatchId: match.selectedMatchId,
    recommendedMatch: match.recommendedMatch,
    hasMatchSelection,
    formatMatchDate: match.formatMatchDate,
    selectMatch: match.selectMatch,
    selectManualMatch: match.selectManualMatch,
    currentProfile: catalog.currentProfile,
    updateCurrentProfile: catalog.updateCurrentProfile,
    sharedRosterError: catalog.sharedRosterError,
    sharedRoster: catalog.sharedRoster,
    useSharedRoster: catalog.useSharedRoster,
    currentStepError,
    validTeam,
    canAdvance,
    saveRoster,
    canNavigateTo,
    navigateTo,
    stepCompleted,
    advance,
  }
}
