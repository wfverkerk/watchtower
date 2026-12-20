import { computed, onMounted, ref, watch, type Ref } from 'vue'
import { groupTeams } from '../domain/schedule'
import type { useLocale } from '../i18n/useLocale'
import { reportError } from '../services/logger'
import { loadStatisticsRoster, loadStatisticsTeams, type StatisticsPlayer } from '../services/statistics'
import { getSupabaseClient } from '../services/supabaseClient'
import type { TeamProfile, TeamProfilePlayer, TeamSetupDraft } from '../services/teamProfiles'
import type { ZoebasTeam } from '../services/zoebasTeams'
import { useSharedJerseyNumbers } from './useSharedJerseyNumbers'

type CatalogProps = {
  rosterProfile?: TeamProfile
  catalogTeams: ZoebasTeam[]
  catalogCached?: boolean
  localOnly?: boolean
}

export function useTeamCatalogSelection(options: {
  props: CatalogProps
  t: ReturnType<typeof useLocale>['t']
  draftProfiles: Ref<TeamProfile[]>
  selected: Ref<[string, string]>
  selectedCatalogTeamId: Ref<string>
  restoredDraft: TeamSetupDraft | null
}) {
  const { props, t, draftProfiles, selected, selectedCatalogTeamId, restoredDraft } = options
  const catalogPlayerIds = ref<string[]>([])
  const sharedRoster = ref<StatisticsPlayer[]>([])
  const sharedRosterError = ref('')
  const sharedTeamIds = ref<string[]>([])
  const localTeamName = ref('')
  const availableTeams = computed(() => [
    ...props.catalogTeams.filter((team) => team.playerNames.length > 0 || sharedTeamIds.value.includes(team.id)),
    ...(props.localOnly
      ? draftProfiles.value
          .filter((profile) => profile.catalogTeamId?.startsWith('local-'))
          .map((profile): ZoebasTeam => ({
            id: profile.catalogTeamId!,
            name: profile.name,
            sourceTeamId: '',
            playerNames: [],
          }))
      : []),
  ])
  const teamSections = computed(() =>
    groupTeams([...new Set(availableTeams.value.map((team) => team.name))], new Set()).map((section) => ({
      group: section.group,
      teams: section.teams.flatMap((name) => availableTeams.value.filter((team) => team.name === name)),
    })),
  )
  const catalogSections = computed(() =>
    teamSections.value.map((section) => ({
      group: section.group,
      teams: section.teams.map((team) => ({ key: team.id, label: team.name })),
    })),
  )
  const currentProfile = computed(() => draftProfiles.value.find((profile) => profile.id === selected.value[0]) ?? null)

  function updateCurrentProfile(profile: TeamProfile) {
    const index = draftProfiles.value.findIndex((item) => item.id === profile.id)
    if (index !== -1) draftProfiles.value[index] = profile
  }

  const jerseys = useSharedJerseyNumbers({
    rosterProfile: props.rosterProfile,
    getProfile: () => currentProfile.value,
    getTeam: () =>
      availableTeams.value.find(
        (team) => team.id === (props.rosterProfile ? currentProfile.value?.catalogTeamId : selectedCatalogTeamId.value),
      ),
    catalogPlayerIds,
    initialBaselines: restoredDraft?.jerseyBaselines,
    restoredDraft: !!restoredDraft,
    useLocalOnly: () => !!props.catalogCached || !navigator.onLine || selectedCatalogTeamId.value.startsWith('local-'),
  })

  function hydrateRosterFromCatalog() {
    if (!props.rosterProfile) return
    const profile = draftProfiles.value.find((item) => item.id === props.rosterProfile?.id)
    const team = props.catalogTeams.find(
      (item) => item.id === (profile?.catalogTeamId ?? props.rosterProfile?.catalogTeamId),
    )
    if (!profile || !team) return
    const used = new Set<string>()
    const catalogPlayers = team.playerNames.map((name, index): TeamProfilePlayer => {
      const saved =
        profile.players.find(
          (player) =>
            !used.has(player.id) &&
            (player.catalogName === name ||
              player.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase() ||
              player.id === `${team.id}-player-${index + 1}`),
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
    profile.players = [...catalogPlayers, ...profile.players.filter((player) => !used.has(player.id))]
    selectedCatalogTeamId.value = team.id
    catalogPlayerIds.value = catalogPlayers.map((player) => player.id)
    void jerseys.load(team, true)
  }

  watch(() => props.catalogTeams, hydrateRosterFromCatalog, { immediate: true, deep: true })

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
      reportError('Failed to load shared teams.', error)
      sharedRosterError.value = t('statistics.rosterLoadError')
    }
  })

  function selectCatalogTeam(teamId: string) {
    selectedCatalogTeamId.value = teamId
    const team = availableTeams.value.find((item) => item.id === teamId)
    if (!team) return

    let profile = draftProfiles.value.find((item) => item.catalogTeamId === team.id)
    const legacyProfile =
      profile ??
      draftProfiles.value.find(
        (item) =>
          item.id === `zoebas-${team.id}` ||
          (team.id === 'x12-1' && item.id === 'zoebas-x12-1') ||
          item.name === team.name ||
          item.name === `Zoebas ${team.name}`,
      )
    const usedPlayerIds = new Set<string>()
    const players = (
      team.playerNames.length
        ? team.playerNames
        : (legacyProfile?.players.map(() => '') ?? Array.from({ length: 5 }, () => ''))
    ).map((name, index): TeamProfilePlayer => {
      const matchesName = (player: TeamProfilePlayer) =>
        (player.catalogName ?? player.name).toLocaleLowerCase() === name.toLocaleLowerCase()
      const saved = team.playerNames.length
        ? (legacyProfile?.players.find(
            (player) =>
              !usedPlayerIds.has(player.id) && player.id === `${team.id}-player-${index + 1}` && matchesName(player),
          ) ?? legacyProfile?.players.find((player) => !usedPlayerIds.has(player.id) && matchesName(player)))
        : legacyProfile?.players[index]
      if (saved) usedPlayerIds.add(saved.id)
      const defaultId = `${team.id}-player-${index + 1}`
      const id =
        saved?.id ??
        (legacyProfile?.players.some((player) => player.id === defaultId) ? crypto.randomUUID() : defaultId)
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
      players.push(
        ...legacyProfile.players.filter((player) => !usedPlayerIds.has(player.id)).map((player) => ({ ...player })),
      )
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
      id,
      name,
      catalogTeamId: id,
      players: Array.from({ length: 5 }, (_, index) => ({
        id: `${id}-player-${index + 1}`,
        name: '',
        jerseyNumber: '',
        isParticipating: false,
        isOnCourt: false,
      })),
    })
    selectedCatalogTeamId.value = id
    localTeamName.value = ''
  }

  let contextRequest = 0
  let contextReady: { teamId: string; promise: Promise<boolean> } | null = null
  watch(
    [selectedCatalogTeamId, () => props.catalogTeams],
    async ([teamId]) => {
      if (props.rosterProfile) return
      const request = ++contextRequest
      jerseys.reset()
      const work = (async () => {
        if (!teamId) return false
        const team = availableTeams.value.find((item) => item.id === teamId)
        if (!team) return false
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
              if (request === contextRequest) sharedRoster.value = roster
            }
          } catch (error) {
            reportError('Failed to load the shared roster.', error)
            if (request === contextRequest) sharedRosterError.value = t('statistics.rosterLoadError')
          }
        }
        if (request !== contextRequest) return false
        void jerseys.load(team, false)
        return true
      })()
      contextReady = { teamId, promise: work }
      await work
    },
    { immediate: true },
  )

  function waitForTeamContext(teamId: string) {
    return contextReady?.teamId === teamId ? contextReady.promise : Promise.resolve(false)
  }

  function useSharedRoster() {
    const profile = currentProfile.value
    if (!profile) return
    const sharedIds = new Set(sharedRoster.value.map((player) => player.id))
    const shared = sharedRoster.value.map((player): TeamProfilePlayer => {
      const saved = profile.players.find((item) => item.id === player.id || item.id === `home-${player.id}`)
      const number = saved?.jerseyNumber || player.jerseyNumber
      return {
        id: player.id,
        name: player.isPrivate ? `Speler ${number}` : (player.name ?? ''),
        jerseyNumber: number,
        ...(player.isPrivate ? { statisticsPrivate: true } : {}),
        isParticipating: saved?.isParticipating ?? !props.rosterProfile,
        isOnCourt: saved?.isOnCourt ?? false,
      }
    })
    profile.players = [
      ...shared,
      ...profile.players
        .filter(
          (player) =>
            !sharedIds.has(player.id) && !(player.id.startsWith('home-') && sharedIds.has(player.id.slice(5))),
        )
        .map((player) =>
          props.rosterProfile ? { ...player } : { ...player, isParticipating: false, isOnCourt: false },
        ),
    ]
  }

  return {
    availableTeams,
    catalogSections,
    localTeamName,
    addLocalTeam,
    currentProfile,
    updateCurrentProfile,
    sharedRoster,
    sharedRosterError,
    useSharedRoster,
    waitForTeamContext,
    jerseyLoading: jerseys.loading,
    jerseySaving: jerseys.saving,
    jerseyError: jerseys.error,
    jerseyBaselines: jerseys.baselines,
    reloadJerseys: jerseys.reload,
    saveJerseys: jerseys.save,
  }
}
