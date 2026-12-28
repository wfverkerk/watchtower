<script setup lang="ts">
import { reportError } from '../services/logger'
import AppNotice from '../ui/AppNotice.vue'
import CurrentMatchCard from '../features/statistics/CurrentMatchCard.vue'
import PlayerStatisticsCard from '../features/statistics/PlayerStatisticsCard.vue'
import StatisticsHistoryCard from '../features/statistics/StatisticsHistoryCard.vue'
import MatchStatisticsPage from './MatchStatisticsPage.vue'
import { errorMessage } from '../domain/guards'
import { computed, onMounted, ref, watch } from 'vue'
import {
  calculatePlayerBoxScore,
  calculatePlayerPlusMinus,
  matchPlayerId,
  playerMatchStats,
  sumPlayerBoxScores,
  sumPlayerStats,
} from '../domain/statistics'
import { fullTeamName } from '../domain/game'
import { useLocale } from '../i18n/useLocale'
import type { MatchLink } from '../services/matchEventLog'
import { isSupabaseConfigured } from '../services/supabaseClient'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import { useFavoriteTeams } from '../composables/useFavoriteTeams'
import { useTeamScope } from '../composables/useTeamScope'
import { setLiveMatchTracker } from '../services/sharedMatch'
import {
  finishStatisticsMatch,
  linkStatisticsPlayer,
  loadMatchScorers,
  loadStatisticsHistory,
  loadStatisticsRoster,
  loadStatisticsTeams,
  selectOfficialScorer,
  type MatchScorers,
  type StatisticsMatch,
  type StatisticsPlayer,
  type StatisticsTeam,
} from '../services/statistics'

const props = defineProps<{
  matchLink: MatchLink | null
  syncStatus: string
  currentTeamId?: string
  backRequest?: number
}>()
const emit = defineEmits<{ finished: []; 'match-completed': []; 'detail-open': [open: boolean] }>()
const { t } = useLocale()
const teams = ref<StatisticsTeam[]>([])
const roster = ref<StatisticsPlayer[]>([])
const history = ref<StatisticsMatch[]>([])
const officialHistory = computed(() => history.value.filter((match) => !match.practice))
const selectedPlayerId = ref('')
const openedMatch = ref<{ match: StatisticsMatch; localPlayerId: string } | null>(null)
const scorers = ref<MatchScorers | null>(null)
const scorerId = ref('')
const liveScorerId = ref('')
const busy = ref(false)
const error = ref('')
let request = 0
let scorerRefreshPending = false
let teamRefreshPending = false
const { favorites } = useFavoriteTeams()
const { scope, selectedTeamName } = useTeamScope()

const selectedStatisticsTeams = computed(() => {
  if (scope.value === 'all') return []
  if (scope.value === 'mine') return teams.value.filter((team) => favorites.value.includes(team.name))
  return teams.value.filter((team) => team.name === selectedTeamName.value)
})
const selectedTeam = computed(
  () =>
    selectedStatisticsTeams.value.find((team) => team.id === props.currentTeamId) ?? selectedStatisticsTeams.value[0],
)
const teamId = computed(() => selectedTeam.value?.id ?? '')
const selectedPlayer = computed(() => roster.value.find((player) => player.id === selectedPlayerId.value))
const playerGames = computed(() => {
  if (!selectedPlayerId.value) return []
  return officialHistory.value.flatMap((match) => {
    const stats = playerMatchStats(match, selectedPlayerId.value, roster.value)
    return stats ? [{ match, stats }] : []
  })
})
const totals = computed(() => sumPlayerStats(playerGames.value.map((item) => item.stats)))
const summaries = computed(() =>
  roster.value.map((player) => {
    const games = officialHistory.value.flatMap((match) => {
      const localPlayer = match.game.players.find(
        (item) => item.teamId === match.game.teams[0].id && matchPlayerId(match, item.id, roster.value) === player.id,
      )
      if (!localPlayer) return []
      return [
        {
          stats: calculatePlayerBoxScore(match.game.actions, localPlayer.id),
          plusMinus: calculatePlayerPlusMinus(match.game, localPlayer.id),
        },
      ]
    })
    return {
      player,
      games: games.length,
      totals: sumPlayerBoxScores(games.map((game) => game.stats)),
      plusMinus:
        games.length && games.every((game) => game.plusMinus !== null)
          ? games.reduce((sum, game) => sum + game.plusMinus!, 0)
          : null,
    }
  }),
)
const editableMatches = computed(() => history.value.filter((match) => match.canEdit))
const openedScheduleGame = computed<ScheduleGame | null>(() => {
  const match = openedMatch.value?.match
  if (!match) return null
  const [home, away] = match.game.teams
  return {
    id: match.id,
    kind: 'result',
    date: match.matchDate ?? match.finishedAt.slice(0, 10),
    startTime: new Date(match.finishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    homeTeam: home?.name ?? '',
    awayTeam: away?.name ?? '',
    homeClub: home?.club,
    awayClub: away?.club,
    homeScore: 0,
    awayScore: 0,
    status: 'Final',
    venue: match.game.matchInfo?.venue ?? '',
  }
})
const openedSession = computed<MatchSession | null>(() => {
  const match = openedMatch.value?.match
  if (!match) return null
  return {
    id: match.id,
    scheduleId: match.id,
    startsAt: match.finishedAt,
    teams: match.game.teams,
    status: 'final',
    closed: true,
    canClose: false,
    canReview: true,
  }
})

function displayPlayer(player: StatisticsPlayer) {
  return player.name || `#${player.jerseyNumber}`
}

function matchLabel(match: StatisticsMatch) {
  const date = match.matchDate || new Date(match.finishedAt).toLocaleDateString()
  const label = `${date} · ${match.game.teams.map(fullTeamName).join(' – ')}`
  return match.practice ? `${label} · ${t('statistics.practiceLabel')}` : label
}

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (reason) {
    reportError('Statistics operation failed.', reason)
    error.value = !isSupabaseConfigured() ? t('sync.notConfigured') : errorMessage(reason)
  } finally {
    busy.value = false
    if (teamRefreshPending) {
      teamRefreshPending = false
      void run(refreshTeam)
    } else if (scorerRefreshPending) {
      scorerRefreshPending = false
      void run(refreshScorers)
    }
  }
}

async function refreshTeams() {
  teams.value = await loadStatisticsTeams()
}

async function refreshScorers() {
  if (!props.matchLink) {
    scorers.value = null
    return
  }
  scorers.value = await loadMatchScorers(props.matchLink.matchId)
  scorerId.value =
    scorers.value.scorerId ??
    scorers.value.officialTrackerId ??
    scorers.value.liveTrackerId ??
    props.matchLink.trackerId
  liveScorerId.value = scorers.value.liveTrackerId ?? ''
  if (scorers.value.finishedAt) emit('finished')
}

async function refreshTeam() {
  const currentTeams = selectedStatisticsTeams.value
  const token = ++request
  if (!currentTeams.length) {
    roster.value = []
    history.value = []
    selectedPlayerId.value = ''
    return
  }
  const results = await Promise.all(
    currentTeams.map(async (team) => ({
      players: await loadStatisticsRoster(team.id),
      matches: (await loadStatisticsHistory(team.id)).map((match) => ({
        ...match,
        statisticsTeamId: team.id,
      })),
    })),
  )
  if (token !== request) return
  roster.value = results
    .flatMap((result) => result.players)
    .filter((player, index, all) => all.findIndex((other) => other.id === player.id) === index)
  history.value = results
    .flatMap((result) => result.matches)
    .filter(
      (match, index, all) =>
        all.findIndex((other) => other.id === match.id && other.statisticsTeamId === match.statisticsTeamId) === index,
    )
  if (!roster.value.some((player) => player.id === selectedPlayerId.value)) selectedPlayerId.value = ''
}

onMounted(() => {
  void run(async () => {
    await refreshTeams()
    await refreshTeam()
    await refreshScorers()
  })
})
watch([scope, () => favorites.value.join('\0')], () => {
  selectedPlayerId.value = ''
  openedMatch.value = null
  if (busy.value) teamRefreshPending = true
  else void run(refreshTeam)
})
watch(
  () => props.matchLink?.matchId,
  () => {
    if (busy.value) scorerRefreshPending = true
    else void run(refreshScorers)
  },
)
watch(
  () => props.syncStatus,
  (status) => {
    if (status !== 'synced' || !props.matchLink) return
    if (busy.value) scorerRefreshPending = true
    else void run(refreshScorers)
  },
)
watch(openedMatch, (value) => emit('detail-open', !!value), { immediate: true })
watch(
  () => props.backRequest,
  () => {
    openedMatch.value = null
  },
)

async function finishMatch() {
  const link = props.matchLink
  if (!link || !teamId.value || !scorerId.value) return
  const scorer = scorers.value?.scorers.find((item) => item.id === scorerId.value)
  if (
    !window.confirm(t('statistics.finishConfirm', { team: selectedTeam.value?.name ?? '', scorer: scorer?.name ?? '' }))
  )
    return
  await run(async () => {
    await finishStatisticsMatch(link.matchId, teamId.value, scorerId.value)
    emit('match-completed')
    await refreshScorers()
    await refreshTeam()
  })
}

async function changeScorer() {
  const link = props.matchLink
  if (!link || !scorerId.value) return
  await run(async () => {
    await selectOfficialScorer(link.matchId, scorerId.value)
    await refreshScorers()
    if (teamId.value) await refreshTeam()
  })
}

async function changeLiveScorer() {
  const link = props.matchLink
  if (!link || !liveScorerId.value) return
  if (!window.confirm(t('sessions.changeLiveConfirm'))) return
  await run(async () => {
    await setLiveMatchTracker(link.matchId, liveScorerId.value)
    await refreshScorers()
  })
}

async function updateLink(match: StatisticsMatch, localId: string, event: Event) {
  const select = event.target as HTMLSelectElement
  const value = select.value
  await run(async () => {
    await linkStatisticsPlayer(
      match.statisticsTeamId ?? teamId.value,
      match.id,
      match.trackerId,
      localId,
      value || null,
    )
    await refreshTeam()
  })
  const current = history.value.find((item) => item.id === match.id) ?? match
  select.value = matchPlayerId(current, localId, roster.value) ?? ''
}

function openMatch(match: StatisticsMatch, localPlayerId: string) {
  openedMatch.value = { match, localPlayerId }
}
</script>

<template>
  <MatchStatisticsPage
    v-if="openedMatch && openedScheduleGame && openedSession"
    :game="openedScheduleGame"
    :session="openedSession"
    :initial-player-id="openedMatch.localPlayerId"
  />
  <section
    v-else
    class="statistics-page [&_select]:min-h-10 [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-panel [&_select]:p-2 [&_select]:text-ink"
  >
    <AppNotice v-if="error" tone="error" role="alert">{{ error }}</AppNotice>
    <p v-if="busy" class="statistics-hint" role="status">{{ t('statistics.loading') }}</p>
    <p v-if="selectedStatisticsTeams.length" class="statistics-hint">
      {{ t('statistics.publicStatisticsHint') }}
    </p>
    <AppNotice v-if="scope === 'all'" tone="info">{{ t('statistics.selectTeamFirst') }}</AppNotice>

    <CurrentMatchCard
      v-if="matchLink && scorers"
      :scorers="scorers"
      :busy="busy"
      :live-scorer-id="liveScorerId"
      :scorer-id="scorerId"
      :team-id="teamId"
      :current-team-id="currentTeamId"
      :sync-status="syncStatus"
      @update:live-scorer-id="liveScorerId = $event"
      @update:scorer-id="scorerId = $event"
      @change-live="changeLiveScorer"
      @change-scorer="changeScorer"
      @finish="finishMatch"
    />

    <template v-if="selectedStatisticsTeams.length">
      <PlayerStatisticsCard
        :roster="roster"
        :summaries="summaries"
        :match-count="officialHistory.length"
        :selected-player-id="selectedPlayerId"
        :selected-player="selectedPlayer"
        :player-games="playerGames"
        :totals="totals"
        :match-label="matchLabel"
        :display-player="displayPlayer"
        @update:selected-player-id="selectedPlayerId = $event"
        @open-match="openMatch"
      />

      <StatisticsHistoryCard
        v-if="editableMatches.length"
        :matches="editableMatches"
        :roster="roster"
        :busy="busy"
        :match-label="matchLabel"
        :display-player="displayPlayer"
        @link="updateLink"
      />
    </template>
  </section>
</template>
