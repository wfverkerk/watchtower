import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useLocale } from '../i18n/useLocale'
import { loadTeamSetupDraft, saveTeamSetupDraft, type TeamProfile, type TeamProfilePlayer, type TeamSetupDraft } from '../services/teamProfiles'
import { getRecommendedMatch, loadZoebasMatches, type ZoebasMatch } from '../services/zoebasMatches'
import { devNow } from '../services/devClock'
import type { ZoebasTeam } from '../services/zoebasTeams'
import { useSharedJerseyNumbers } from '../composables/useSharedJerseyNumbers'
import { useOpponentTeams } from '../composables/useOpponentTeams'
import { loadStatisticsRoster, loadStatisticsTeams, type StatisticsPlayer } from '../services/statistics'
import { getSupabaseClient } from '../services/supabaseClient'
import { groupTeams } from '../domain/schedule'
import { trackUsage } from '../services/usageAnalytics'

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
  save: [profiles: TeamProfile[], selectedProfileIds: [string, string], match: ZoebasMatch | null, manualOpponentName: string, manualStart: string, opponentClub: string]
  'save-roster': [profile: TeamProfile]
}
export type TeamSetupDialogEmit = {
  (event: 'cancel'): void
  (event: 'save', profiles: TeamProfile[], selectedProfileIds: [string, string], match: ZoebasMatch | null, manualOpponentName: string, manualStart: string, opponentClub: string): void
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
    console.error('Failed to load team setup draft.', error)
    draftStorageError.value = 'errors.loadTeams'
    draftLoadFailed = true
  }
}
const draftProfiles = ref((props.rosterProfile ? [props.rosterProfile] : restoredDraft?.profiles ?? props.profiles).map((profile) => ({
  ...profile,
  players: profile.players.map((player) => ({ ...player, isParticipating: restoredDraft || props.rosterProfile ? player.isParticipating : !!player.name.trim() })),
})))
const selected = ref<[string, string]>(props.rosterProfile
  ? [props.rosterProfile.id, props.selectedProfileIds[1]]
  : [...(restoredDraft?.selectedProfileIds ?? props.selectedProfileIds)])
const selectedCatalogTeamId = ref(
  restoredDraft?.catalogTeamId || (draftProfiles.value.find((profile) => profile.id === selected.value[0])?.catalogTeamId ?? ''),
)
const matches = ref<ZoebasMatch[]>([])
const matchLoading = ref(false)
const matchError = ref('')
const selectedMatchId = ref('')
const manualOpponentName = ref('')
const { teams: opponentTeams, refreshOpponentTeams } = useOpponentTeams()
const manualStart = ref('')
type OpponentPlayerDraft = { id: string; name: string; jerseyNumber: string }
const newOpponentPlayer = (): OpponentPlayerDraft => ({ id: crypto.randomUUID(), name: '', jerseyNumber: '' })
const opponentPlayers = ref<OpponentPlayerDraft[]>(Array.from({ length: 5 }, (_, index) => ({
  id: crypto.randomUUID(),
  name: t('teamSetup.defaultOpponentPlayer', { number: index + 4 }),
  jerseyNumber: String(index + 4),
})))
const opponentTeamName = ref('')
// A practice opponent keeps its club apart; without a team the club name is the team name.
const practiceOpponentName = computed(() => opponentTeamName.value.trim() || manualOpponentName.value.trim())
const enteredOpponentPlayers = computed(() => opponentPlayers.value.filter((player) => player.name.trim() || player.jerseyNumber))
const opponentError = computed(() => {
  if (!manualOpponentName.value.trim()) return t('teamSetup.opponentNameRequired')
  const entered = enteredOpponentPlayers.value
  if (entered.some((player) => !player.name.trim() || !/^\d{1,2}$/.test(player.jerseyNumber))) {
    return t('teamSetup.participantDetailsRequired')
  }
  if (entered.length < 2) return t('teamSetup.opponentMinPlayers')
  if (new Set(entered.map((player) => Number(player.jerseyNumber))).size !== entered.length) return t('teamSetup.duplicateNumbers')
  return ''
})
const catalogPlayerIds = ref<string[]>([])
const sharedRoster = ref<StatisticsPlayer[]>([])
const sharedRosterError = ref('')
const sharedTeamIds = ref<string[]>([])
const localTeamName = ref('')
const availableTeams = computed(() => [
  ...props.catalogTeams.filter((team) => team.playerNames.length > 0 || sharedTeamIds.value.includes(team.id)),
  ...(props.localOnly ? draftProfiles.value.filter((profile) => profile.catalogTeamId?.startsWith('local-'))
    .map((profile): ZoebasTeam => ({ id: profile.catalogTeamId!, name: profile.name, sourceTeamId: '', playerNames: [] })) : []),
])
// Same sections as the favorite team picker; the catalog has no test teams.
const teamSections = computed(() => groupTeams([...new Set(availableTeams.value.map((team) => team.name))], new Set())
  .map((section) => ({
    group: section.group,
    teams: section.teams.flatMap((name) => availableTeams.value.filter((team) => team.name === name)),
  })))
const catalogSections = computed(() => teamSections.value.map((section) => ({
  group: section.group,
  teams: section.teams.map((team) => ({ key: team.id, label: team.name })),
})))
const currentProfile = computed(() =>
  draftProfiles.value.find((profile) => profile.id === selected.value[0]) ?? null,
)
const {
  loading: jerseyLoading,
  saving: jerseySaving,
  error: jerseyError,
  baselines: jerseyBaselines,
  reset: resetJerseys,
  load: loadJerseys,
  reload: reloadJerseys,
  save: saveJerseys,
} = useSharedJerseyNumbers({
  rosterProfile: props.rosterProfile,
  getProfile: () => currentProfile.value,
  getTeam: () => availableTeams.value.find((team) =>
    team.id === (props.rosterProfile ? currentProfile.value?.catalogTeamId : selectedCatalogTeamId.value),
  ),
  catalogPlayerIds,
  initialBaselines: restoredDraft?.jerseyBaselines,
  restoredDraft: !!restoredDraft,
  useLocalOnly: () => !!props.catalogCached || !navigator.onLine || selectedCatalogTeamId.value.startsWith('local-'),
})
const participatingPlayers = computed(() => currentProfile.value?.players.filter((player) => player.isParticipating) ?? [])
const selectedMatch = computed(() => matches.value.find((match) => match.id === selectedMatchId.value) ?? null)
const recommendedMatch = computed(() => getRecommendedMatch(matches.value))
const upcomingMatches = computed(() => matches.value.filter((match) =>
  new Date(`${match.date}T${match.startTime}:00`).getTime() >= devNow(),
))
const pastMatches = computed(() => matches.value.filter((match) =>
  new Date(`${match.date}T${match.startTime}:00`).getTime() < devNow(),
))
const hasMatchSelection = computed(() => props.practice ? !opponentError.value : !!selectedMatch.value || (
  !!manualOpponentName.value.trim() && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(manualStart.value)
  && Number.isFinite(new Date(manualStart.value).getTime())
))

function hydrateRosterFromCatalog() {
  if (!props.rosterProfile) return
  const profile = draftProfiles.value.find((item) => item.id === props.rosterProfile?.id)
  const team = props.catalogTeams.find((item) => item.id === (profile?.catalogTeamId ?? props.rosterProfile?.catalogTeamId))
  if (!profile || !team) return
  const used = new Set<string>()
  const catalogPlayers = team.playerNames.map((name, index): TeamProfilePlayer => {
    const saved = profile.players.find((player) =>
      !used.has(player.id)
      && (
        player.catalogName === name
        || player.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase()
        || player.id === `${team.id}-player-${index + 1}`
      ),
    ) ?? profile.players[index]
    if (saved) used.add(saved.id)
    return {
      id: saved?.id ?? `${team.id}-player-${index + 1}`,
      name: saved?.name || name,
      jerseyNumber: saved?.jerseyNumber ?? '',
      catalogName: name,
      isParticipating: saved?.isParticipating ?? true,
      isOnCourt: saved?.isOnCourt ?? false,
      ...(saved?.statisticsPrivate ? { statisticsPrivate: true } : {}),
    }
  })
  profile.name = team.name
  profile.catalogTeamId = team.id
  profile.players = [
    ...catalogPlayers,
    ...profile.players.filter((player) => !used.has(player.id)),
  ]
  selectedCatalogTeamId.value = team.id
  catalogPlayerIds.value = catalogPlayers.map((player) => player.id)
  void loadJerseys(team, true)
}

watch(() => props.catalogTeams, hydrateRosterFromCatalog, { immediate: true, deep: true })

onMounted(() => {
  if (!props.rosterProfile) void refreshOpponentTeams()
})

onMounted(async () => {
  if (!navigator.onLine || props.catalogCached) return
  try {
    const client = getSupabaseClient()
    if (!client) return
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    if (data.session) {
      sharedTeamIds.value = (await loadStatisticsTeams()).map((team) => team.id)
      const rosterTeamId = props.rosterProfile?.catalogTeamId
      if (rosterTeamId && sharedTeamIds.value.includes(rosterTeamId)) {
        sharedRoster.value = await loadStatisticsRoster(rosterTeamId)
      }
    }
  } catch (error) {
    console.error('Failed to load shared teams.', error)
    sharedRosterError.value = t('statistics.rosterLoadError')
  }
})

watch([draftProfiles, selected, selectedCatalogTeamId, jerseyBaselines], () => {
  if (props.rosterProfile || !selectedCatalogTeamId.value || draftLoadFailed) return
  try {
    saveTeamSetupDraft({
      profiles: draftProfiles.value,
      selectedProfileIds: selected.value,
      catalogTeamId: selectedCatalogTeamId.value,
      jerseyBaselines: jerseyBaselines.value,
    })
    draftStorageError.value = ''
  } catch (error) {
    console.error('Failed to save team setup draft.', error)
    draftStorageError.value = 'errors.saveTeams'
  }
}, { deep: true })

function selectCatalogTeam(teamId: string) {
  selectedCatalogTeamId.value = teamId
  const team = availableTeams.value.find((item) => item.id === teamId)
  if (!team) return

  let profile = draftProfiles.value.find((item) => item.catalogTeamId === team.id)
  const legacyProfile = profile ?? draftProfiles.value.find((item) =>
      item.id === `zoebas-${team.id}`
      || (team.id === 'x12-1' && item.id === 'zoebas-x12-1')
      || item.name === team.name
      || item.name === `Zoebas ${team.name}`,
    )
  const usedPlayerIds = new Set<string>()
  const players = (team.playerNames.length ? team.playerNames : legacyProfile?.players.map(() => '') ?? Array.from({ length: 5 }, () => '')).map((name, index): TeamProfilePlayer => {
      const matchesName = (player: TeamProfilePlayer) => (player.catalogName ?? player.name).toLocaleLowerCase() === name.toLocaleLowerCase()
      const saved = team.playerNames.length
        ? legacyProfile?.players.find((player) => !usedPlayerIds.has(player.id) && player.id === `${team.id}-player-${index + 1}` && matchesName(player))
          ?? legacyProfile?.players.find((player) => !usedPlayerIds.has(player.id) && matchesName(player))
        : legacyProfile?.players[index]
      if (saved) usedPlayerIds.add(saved.id)
      const defaultId = `${team.id}-player-${index + 1}`
      const id = saved?.id ?? (legacyProfile?.players.some((player) => player.id === defaultId) ? crypto.randomUUID() : defaultId)
      usedPlayerIds.add(id)
      return {
        id,
        name: saved?.name || name,
        jerseyNumber: saved?.jerseyNumber ?? '',
        ...(team.playerNames.length ? { catalogName: name } : {}),
        isParticipating: saved?.isParticipating ?? !!name.trim(),
        isOnCourt: saved?.isOnCourt ?? false,
      }
    })
  if (legacyProfile) {
    players.push(...legacyProfile.players
      .filter((player) => !usedPlayerIds.has(player.id))
      .map((player) => ({ ...player })))
  }
  profile = {
    id: legacyProfile?.id ?? `zoebas-${team.id}`,
    name: team.name,
    catalogTeamId: team.id,
    players,
  }
  const profileIndex = draftProfiles.value.findIndex((item) => item.id === profile?.id)
  if (profileIndex >= 0) draftProfiles.value.splice(profileIndex, 1, profile)
  else draftProfiles.value.push(profile)
  selected.value[0] = profile.id
  catalogPlayerIds.value = players.slice(0, team.playerNames.length).map((player) => player.id)
}

function addLocalTeam() {
  const name = localTeamName.value.trim()
  if (!name) return
  const id = `local-${crypto.randomUUID()}`
  draftProfiles.value.push({
    id, name, catalogTeamId: id,
    players: Array.from({ length: 5 }, (_, index) => ({
      id: `${id}-player-${index + 1}`, name: '', jerseyNumber: '', isParticipating: false, isOnCourt: false,
    })),
  })
  selectedCatalogTeamId.value = id
  localTeamName.value = ''
}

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
watch([selectedCatalogTeamId, () => props.catalogTeams], async ([teamId], previous) => {
  if (props.rosterProfile) return
  const request = ++matchRequest
  resetJerseys()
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
  selectCatalogTeam(teamId)
  sharedRoster.value = []
  sharedRosterError.value = ''
  if (!props.catalogCached && navigator.onLine && !team.id.startsWith('local-')) {
    try {
      const client = getSupabaseClient()
      const { data, error } = client ? await client.auth.getSession() : { data: { session: null }, error: null }
      if (error) throw error
      if (data.session && (await loadStatisticsTeams()).some((item) => item.id === teamId)) {
        const roster = await loadStatisticsRoster(teamId)
        if (request === matchRequest) sharedRoster.value = roster
      }
    } catch (error) {
      console.error('Failed to load the shared roster.', error)
      if (request === matchRequest) sharedRosterError.value = t('statistics.rosterLoadError')
    }
  }
  if (request !== matchRequest) return
  void loadJerseys(team, false)
  if (props.practice || props.catalogCached || !navigator.onLine || team.id.startsWith('local-')) return
  matchLoading.value = true
  try {
    const fetchedMatches = await loadZoebasMatches(team.sourceTeamId)
    if (request !== matchRequest) return
    matches.value = fetchedMatches
  } catch (error) {
    console.error('Failed to load the Zoebas match schedule.', error)
    if (request === matchRequest) matchError.value = t('errors.loadMatchSchedule')
  } finally {
    if (request === matchRequest) matchLoading.value = false
  }
}, { immediate: true })

function useSharedRoster() {
  const profile = currentProfile.value
  if (!profile) return
  const sharedIds = new Set(sharedRoster.value.map((player) => player.id))
  const shared = sharedRoster.value.map((player): TeamProfilePlayer => {
    const saved = profile.players.find((item) => item.id === player.id || item.id === `home-${player.id}`)
    const number = saved?.jerseyNumber || player.jerseyNumber
    return {
      id: player.id,
      name: player.isPrivate ? `Speler ${number}` : player.name ?? '',
      jerseyNumber: number,
      ...(player.isPrivate ? { statisticsPrivate: true } : {}),
      isParticipating: saved?.isParticipating ?? !props.rosterProfile,
      isOnCourt: saved?.isOnCourt ?? false,
    }
  })
  profile.players = [...shared, ...profile.players.filter((player) =>
    !sharedIds.has(player.id) && !(player.id.startsWith('home-') && sharedIds.has(player.id.slice(5))))
    .map((player) => props.rosterProfile ? { ...player } : { ...player, isParticipating: false, isOnCourt: false })]
}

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
  const error = participantError(currentProfile.value ?? undefined)
  if (error) return error
  if (props.requireOnCourt && participatingPlayers.value.filter((player) => player.isOnCourt).length < 2) {
    return t('teamSetup.rosterMinOnCourt')
  }
  return ''
})
const validTeam = computed(() => (!props.catalogError || selectedCatalogTeamId.value.startsWith('local-'))
  && !jerseyLoading.value && !jerseyError.value && !!availableTeams.value.find((team) => team.id === selectedCatalogTeamId.value))
const canAdvance = computed(() => {
  if (props.rosterProfile) return !currentStepError.value
  if (step.value === 0) return validTeam.value
  if (step.value === 1) return validTeam.value && !currentStepError.value
  return hasMatchSelection.value
})

async function saveRoster() {
  const profile = currentProfile.value
  if (!profile || !canAdvance.value) return
  if (!await saveJerseys()) return
  setupFinished = true
  trackUsage('flow_completed', { flow: 'team_setup', step: steps[step.value] })
  emit('save-roster', profile)
}

function save() {
  if (!canAdvance.value || participantError(currentProfile.value ?? undefined)) return
  const opponentId = 'watchtower-placeholder-opponent'
  const opponent: TeamProfile = {
    id: opponentId,
    name: (props.practice ? practiceOpponentName.value : manualOpponentName.value.trim()) || t('teamSetup.away'),
    players: props.practice
      ? enteredOpponentPlayers.value.map((player) => ({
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
  emit('save', [...draftProfiles.value.filter((profile) => profile.id !== opponentId), opponent], [selected.value[0], opponentId], props.practice ? null : selectedMatch.value, props.practice ? practiceOpponentName.value : manualOpponentName.value.trim(), props.practice ? '' : manualStart.value, props.practice ? manualOpponentName.value.trim() : '')
}

function advance() {
  if (!canAdvance.value) return
  if (step.value === steps.length - 1) save()
  else void navigateTo(step.value + 1)
}

function canNavigateTo(index: number) {
  return !jerseySaving.value && (index <= step.value || (index === step.value + 1 && canAdvance.value))
}

async function navigateTo(index: number) {
  if (!canNavigateTo(index)) return
  const movingForward = index > step.value
  if (step.value === 1 && index === 2) {
    if (!await saveJerseys()) return
  }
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
  return validTeam.value && !participantError(currentProfile.value ?? undefined)
}

  return {
  t, steps, step, stepContent, draftStorageError,
  jerseySaving, jerseyLoading, jerseyError, reloadJerseys,
  catalogSections, selectedCatalogTeamId, availableTeams, localTeamName,
  addLocalTeam, opponentTeamName, opponentTeams, opponentPlayers,
  enteredOpponentPlayers, opponentError, newOpponentPlayer,
  manualOpponentName, manualStart, matchLoading, matchError, matches,
  upcomingMatches, pastMatches, selectedMatchId, recommendedMatch,
  hasMatchSelection, formatMatchDate, selectMatch, selectManualMatch,
  currentProfile, sharedRosterError, sharedRoster, useSharedRoster,
  currentStepError, validTeam, canAdvance, saveRoster, canNavigateTo,
  navigateTo, stepCompleted, advance,
}
}
