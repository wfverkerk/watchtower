<script setup lang="ts">
import { reportError } from '../services/logger'
import AppNotice from '../ui/AppNotice.vue'
import CurrentMatchCard from '../features/statistics/CurrentMatchCard.vue'
import PlayerStatisticsCard from '../features/statistics/PlayerStatisticsCard.vue'
import StatisticsHistoryCard from '../features/statistics/StatisticsHistoryCard.vue'
import MatchHistorySection from '../features/statistics/MatchHistorySection.vue'
import MatchStatisticsPage from './MatchStatisticsPage.vue'
import { errorMessage } from '../domain/guards'
import { computed, onMounted, ref, watch } from 'vue'
import {
  calculatePlayerBoxScore,
  calculatePlayerPlusMinus,
  matchPlayerId,
  sumPlayerBoxScores,
} from '../domain/statistics'
import { fullTeamName, getScore } from '../domain/game'
import { useLocale } from '../i18n/useLocale'
import type { MatchLink } from '../services/matchEventLog'
import { isSupabaseConfigured } from '../services/supabaseClient'
import { groupByDay, isTestScheduleGame, type ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import { useFavoriteTeams } from '../composables/useFavoriteTeams'
import { useTeamScope } from '../composables/useTeamScope'
import { useUpcomingGames } from '../composables/useUpcomingGames'
import { setLiveMatchTracker } from '../services/sharedMatch'
import { activeServerScenario } from '../services/serverScenario'
import { loadScheduleTab } from '../services/scheduleTab'
import { useOpponentTeams } from '../composables/useOpponentTeams'
import { prettyClubName } from '../services/opponentTeams'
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
  configured?: boolean
  hasCurrentGame?: boolean
  currentMatchId?: string | null
  testTeamsActive?: boolean
}>()
const emit = defineEmits<{ finished: []; 'match-completed': []; 'detail-open': [open: boolean] }>()
const { t } = useLocale()
const teams = ref<StatisticsTeam[]>([])
const roster = ref<StatisticsPlayer[]>([])
const history = ref<StatisticsMatch[]>([])
const officialHistory = computed(() => history.value.filter((match) => !match.practice))
const openedScheduleMatch = ref<{ game: ScheduleGame; session: MatchSession } | null>(null)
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
const { teams: opponentTeams } = useOpponentTeams()
const serverScenario = activeServerScenario()
const historyTestMode = computed(
  () => props.testTeamsActive ?? (import.meta.env.DEV && (serverScenario !== null || loadScheduleTab() === 'test')),
)
const {
  error: historyError,
  scheduleError,
  historyDays,
  historyCollapsible,
  sessionForGame,
} = useUpcomingGames({
  configured: computed(() => props.configured ?? false),
  hasCurrentGame: computed(() => props.hasCurrentGame ?? false),
  currentMatchId: computed(() => props.currentMatchId ?? null),
  testMode: historyTestMode,
})

const selectedStatisticsTeams = computed(() => {
  if (historyTestMode.value) return teams.value
  if (scope.value === 'all') return []
  if (scope.value === 'mine') return teams.value.filter((team) => favorites.value.includes(team.name))
  return teams.value.filter((team) => team.name === selectedTeamName.value)
})
const selectedTeam = computed(
  () =>
    selectedStatisticsTeams.value.find((team) => team.id === props.currentTeamId) ?? selectedStatisticsTeams.value[0],
)
const displayedHistoryDays = computed(() => {
  if (!historyTestMode.value) return historyDays.value
  return groupByDay(
    history.value
      .slice()
      .sort((left, right) => right.finishedAt.localeCompare(left.finishedAt))
      .map((match) => {
        const [home, away] = match.game.teams
        const scores = getScore(match.game)
        return {
          id: match.id,
          kind: 'result' as const,
          date: match.matchDate ?? match.finishedAt.slice(0, 10),
          startTime: new Date(match.finishedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          homeTeam: home?.name ?? '',
          awayTeam: away?.name ?? '',
          homeScore: scores.find((score) => score.id === home?.id)?.points ?? 0,
          awayScore: scores.find((score) => score.id === away?.id)?.points ?? 0,
          status: 'Final',
          venue: match.game.matchInfo?.venue ?? 'Testhal',
          homeClub: home?.club ? prettyClubName(opponentTeams.value, home.club) : home?.club,
          awayClub: away?.club ? prettyClubName(opponentTeams.value, away.club) : away?.club,
          hasStats: true,
        }
      }),
  )
})
const recentForm = computed(() => {
  if (historyTestMode.value) {
    return officialHistory.value
      .slice()
      .sort((left, right) => right.finishedAt.localeCompare(left.finishedAt))
      .slice(0, 5)
      .map((match) => {
        const trackedTeam = match.game.teams.find((team) => team.zoebas) ?? match.game.teams[0]
        const scores = getScore(match.game)
        const trackedPoints = scores.find((item) => item.id === trackedTeam?.id)?.points ?? 0
        const opponentPoints = scores.find((item) => item.id !== trackedTeam?.id)?.points ?? 0
        const [home, away] = match.game.teams
        const homePoints = scores.find((item) => item.id === home?.id)?.points ?? 0
        const awayPoints = scores.find((item) => item.id === away?.id)?.points ?? 0
        return formResult(trackedPoints, opponentPoints, {
          homeTeam: home?.name ?? '',
          awayTeam: away?.name ?? '',
          homeScore: homePoints,
          awayScore: awayPoints,
          homeClub: home?.club,
          awayClub: away?.club,
        })
      })
  }

  const teamName = selectedTeam.value?.name
  if (!teamName) return []
  return displayedHistoryDays.value
    .flatMap((day) => day.games)
    .filter((game) => !isTestScheduleGame(game) && game.homeScore !== null && game.awayScore !== null)
    .flatMap((game) => {
      const side = scheduleSideForTeam(game, teamName)
      if (!side) return []
      const trackedPoints = side === 'home' ? game.homeScore! : game.awayScore!
      const opponentPoints = side === 'home' ? game.awayScore! : game.homeScore!
      return [
        {
          sortKey: `${game.date}T${game.startTime}`,
          item: formResult(trackedPoints, opponentPoints, {
            homeTeam: game.homeTeam,
            awayTeam: game.awayTeam,
            homeScore: game.homeScore!,
            awayScore: game.awayScore!,
            homeClub: game.homeClub ? prettyClubName(opponentTeams.value, game.homeClub) : game.homeClub,
            awayClub: game.awayClub ? prettyClubName(opponentTeams.value, game.awayClub) : game.awayClub,
          }),
        },
      ]
    })
    .sort((left, right) => right.sortKey.localeCompare(left.sortKey))
    .slice(0, 5)
    .map(({ item }) => item)
})
const teamId = computed(() => selectedTeam.value?.id ?? '')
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
function displayPlayer(player: StatisticsPlayer) {
  return player.name || `#${player.jerseyNumber}`
}

type FormMatch = {
  homeTeam: string
  awayTeam: string
  homeScore: number
  awayScore: number
  homeClub?: string | null
  awayClub?: string | null
}

function formResult(trackedPoints: number, opponentPoints: number, match: FormMatch) {
  const result: 'win' | 'draw' | 'loss' =
    trackedPoints > opponentPoints ? 'win' : trackedPoints < opponentPoints ? 'loss' : 'draw'
  return {
    result,
    code: (result === 'win' ? 'W' : result === 'draw' ? 'D' : 'L') as 'W' | 'D' | 'L',
    label: t(`statistics.form.${result}`),
    match,
  }
}

function scheduleSideForTeam(game: ScheduleGame, teamName: string): 'home' | 'away' | null {
  const normalizedTeam = normalizeTeamName(teamName)
  const homeTeam = normalizeTeamName(game.homeTeam)
  const awayTeam = normalizeTeamName(game.awayTeam)
  const homeFullTeam = normalizeTeamName(`${game.homeClub ?? ''} ${game.homeTeam}`)
  const awayFullTeam = normalizeTeamName(`${game.awayClub ?? ''} ${game.awayTeam}`)
  const homeMatches = normalizedTeam === homeTeam || normalizedTeam === homeFullTeam
  const awayMatches = normalizedTeam === awayTeam || normalizedTeam === awayFullTeam
  const zoebas = normalizeTeamName('Zoebas')
  const homeIsZoebas = normalizeTeamName(game.homeClub ?? '') === zoebas
  const awayIsZoebas = normalizeTeamName(game.awayClub ?? '') === zoebas

  if (homeIsZoebas && homeMatches) return 'home'
  if (awayIsZoebas && awayMatches) return 'away'
  if (game.homeClub || game.awayClub) return null
  if (homeMatches) return 'home'
  if (awayMatches) return 'away'
  return null
}

function normalizeTeamName(value: string) {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

function displayedSessionForGame(game: ScheduleGame): MatchSession | undefined {
  if (historyTestMode.value) {
    const match = history.value.find((item) => item.id === game.id)
    if (match) {
      return {
        id: match.id,
        scheduleId: match.id,
        startsAt: match.finishedAt,
        loggingStartedAt: match.snapshotUpdatedAt,
        teams: match.game.teams,
        status: 'final',
        closed: true,
        canClose: false,
        canReview: true,
      }
    }
  }
  return sessionForGame(game)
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
}

onMounted(() => {
  void run(async () => {
    await refreshTeams()
    await refreshTeam()
    await refreshScorers()
  })
})
watch([scope, () => favorites.value.join('\0'), historyTestMode], () => {
  openedScheduleMatch.value = null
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
watch(openedScheduleMatch, (scheduleMatch) => emit('detail-open', !!scheduleMatch), {
  immediate: true,
})
watch(
  () => props.backRequest,
  () => {
    openedScheduleMatch.value = null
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

function openScheduleMatch(game: ScheduleGame, session: MatchSession) {
  openedScheduleMatch.value = { game, session }
}
</script>

<template>
  <MatchStatisticsPage
    v-if="openedScheduleMatch"
    :game="openedScheduleMatch.game"
    :session="openedScheduleMatch.session"
  />
  <section
    v-else
    class="statistics-page [&_select]:min-h-10 [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-panel [&_select]:p-2 [&_select]:text-ink"
  >
    <AppNotice v-if="error" tone="error" role="alert">{{ error }}</AppNotice>
    <p v-if="busy" class="statistics-hint" role="status">{{ t('statistics.loading') }}</p>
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
        :team-name="selectedTeam?.name ?? ''"
        :recent-form="recentForm"
      />
    </template>

    <AppNotice v-if="historyError" tone="error" role="alert">{{ historyError }}</AppNotice>
    <AppNotice v-if="scheduleError" tone="error" role="alert">{{ scheduleError }}</AppNotice>
    <MatchHistorySection
      :days="displayedHistoryDays"
      :session-for-game="displayedSessionForGame"
      :collapsible="historyCollapsible"
      @open-statistics="openScheduleMatch"
    />

    <StatisticsHistoryCard
      v-if="selectedStatisticsTeams.length && editableMatches.length"
      :matches="editableMatches"
      :roster="roster"
      :busy="busy"
      :match-label="matchLabel"
      :display-player="displayPlayer"
      @link="updateLink"
    />
  </section>
</template>
