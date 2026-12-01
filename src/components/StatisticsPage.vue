<script setup lang="ts">
import PageHeader from './PageHeader.vue'
import AppButton from './ui/AppButton.vue'
import AppNotice from './ui/AppNotice.vue'
import TeamAccessCard from './TeamAccessCard.vue'
import CurrentMatchCard from './CurrentMatchCard.vue'
import StatisticsRosterCard from './StatisticsRosterCard.vue'
import PlayerStatisticsCard from './PlayerStatisticsCard.vue'
import StatisticsHistoryCard from './StatisticsHistoryCard.vue'
import { errorMessage } from '../domain/guards'
import { computed, onMounted, ref, watch } from 'vue'
import { matchPlayerId, playerMatchStats, sumPlayerStats, type PlayerStatKey } from '../domain/statistics'
import { fullTeamName } from '../domain/game'
import { useLocale } from '../i18n/useLocale'
import type { MatchLink } from '../services/matchEventLog'
import { isSupabaseConfigured } from '../services/supabaseClient'
import { setLiveMatchTracker } from '../services/sharedMatch'
import {
  finishStatisticsMatch, joinStatisticsTeam, linkStatisticsPlayer, loadMatchScorers, loadStatisticsHistory,
  loadStatisticsRoster, loadStatisticsTeams, saveStatisticsPlayer, selectOfficialScorer,
  type MatchScorers, type StatisticsMatch, type StatisticsPlayer, type StatisticsTeam,
} from '../services/statistics'

const props = defineProps<{ matchLink: MatchLink | null; syncStatus: string; currentTeamId?: string }>()
const emit = defineEmits<{ close: []; 'coach-login': []; finished: []; 'match-completed': [] }>()
const { t } = useLocale()
const teams = ref<StatisticsTeam[]>([])
const teamId = ref('')
const code = ref('')
const roster = ref<StatisticsPlayer[]>([])
const history = ref<StatisticsMatch[]>([])
const includePractice = ref(false)
const practiceCount = computed(() => history.value.filter((match) => match.practice).length)
const visibleHistory = computed(() => includePractice.value ? history.value : history.value.filter((match) => !match.practice))
const selectedPlayerId = ref('')
const selectedMetric = ref<PlayerStatKey>('points')
const trendCount = ref(10)
const scorers = ref<MatchScorers | null>(null)
const scorerId = ref('')
const liveScorerId = ref('')
const busy = ref(false)
const error = ref('')
const editingPlayerId = ref<string | null>(null)
const playerName = ref('')
const playerNumber = ref('')
const playerPrivate = ref(false)
let request = 0
let scorerRefreshPending = false

const selectedTeam = computed(() => teams.value.find((team) => team.id === teamId.value))
const selectedPlayer = computed(() => roster.value.find((player) => player.id === selectedPlayerId.value))
const playerGames = computed(() => {
  if (!selectedPlayerId.value) return []
  return visibleHistory.value.flatMap((match) => {
    const stats = playerMatchStats(match, selectedPlayerId.value, roster.value)
    return stats ? [{ match, stats }] : []
  })
})
const totals = computed(() => sumPlayerStats(playerGames.value.map((item) => item.stats)))
const trend = computed(() => [...playerGames.value].sort((a, b) => {
  const first = a.match.matchDate ?? a.match.finishedAt.slice(0, 10)
  const second = b.match.matchDate ?? b.match.finishedAt.slice(0, 10)
  return first.localeCompare(second) || a.match.finishedAt.localeCompare(b.match.finishedAt)
}).slice(-trendCount.value))
const maxTrend = computed(() => Math.max(1, ...trend.value.map((item) => item.stats[selectedMetric.value])))
const trendPoints = computed(() => trend.value.map((item, index) => {
  const x = trend.value.length === 1 ? 50 : 5 + index * 90 / (trend.value.length - 1)
  return `${x},${90 - item.stats[selectedMetric.value] * 80 / maxTrend.value}`
}).join(' '))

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
    console.error('Statistics operation failed.', reason)
    error.value = !isSupabaseConfigured() ? t('sync.notConfigured') : errorMessage(reason)
  } finally {
    busy.value = false
    if (scorerRefreshPending) {
      scorerRefreshPending = false
      void run(refreshScorers)
    }
  }
}

async function refreshTeams() {
  teams.value = await loadStatisticsTeams()
  if (!teams.value.some((team) => team.id === teamId.value)) {
    teamId.value = teams.value.find((team) => team.id === props.currentTeamId)?.id ?? teams.value[0]?.id ?? ''
  }
}

async function refreshScorers() {
  if (!props.matchLink) { scorers.value = null; return }
  scorers.value = await loadMatchScorers(props.matchLink.matchId)
  scorerId.value = scorers.value.scorerId ?? scorers.value.officialTrackerId ?? scorers.value.liveTrackerId ?? props.matchLink.trackerId
  liveScorerId.value = scorers.value.liveTrackerId ?? ''
  if (scorers.value.finishedAt) emit('finished')
}

async function refreshTeam() {
  const current = teamId.value
  const token = ++request
  if (!current) { roster.value = []; history.value = []; return }
  const [players, matches] = await Promise.all([loadStatisticsRoster(current), loadStatisticsHistory(current)])
  if (token !== request) return
  roster.value = players
  history.value = matches
  if (!players.some((player) => player.id === selectedPlayerId.value)) selectedPlayerId.value = players[0]?.id ?? ''
}

onMounted(() => { void run(async () => { await refreshTeams(); await refreshTeam(); await refreshScorers() }) })
watch(teamId, () => { void run(refreshTeam) })
watch(() => props.matchLink?.matchId, () => {
  if (busy.value) scorerRefreshPending = true
  else void run(refreshScorers)
})
watch(() => props.syncStatus, (status) => {
  if (status !== 'synced' || !props.matchLink) return
  if (busy.value) scorerRefreshPending = true
  else void run(refreshScorers)
})

async function joinTeam() {
  await run(async () => {
    const joined = await joinStatisticsTeam(code.value)
    code.value = ''
    await refreshTeams()
    teamId.value = joined
    await refreshTeam()
  })
}

async function savePlayer() {
  await run(async () => {
    await saveStatisticsPlayer(teamId.value, editingPlayerId.value, playerName.value, playerNumber.value, playerPrivate.value)
    editingPlayerId.value = null
    playerName.value = ''
    playerNumber.value = ''
    playerPrivate.value = false
    await refreshTeam()
  })
}

function editPlayer(player: StatisticsPlayer) {
  editingPlayerId.value = player.id
  playerName.value = player.name ?? ''
  playerNumber.value = player.jerseyNumber
  playerPrivate.value = player.isPrivate
}

async function finishMatch() {
  const link = props.matchLink
  if (!link || !teamId.value || !scorerId.value) return
  const scorer = scorers.value?.scorers.find((item) => item.id === scorerId.value)
  if (!window.confirm(t('statistics.finishConfirm', { team: selectedTeam.value?.name ?? '', scorer: scorer?.name ?? '' }))) return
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
    await linkStatisticsPlayer(teamId.value, match.id, match.trackerId, localId, value || null)
    await refreshTeam()
  })
  const current = history.value.find((item) => item.id === match.id) ?? match
  select.value = matchPlayerId(current, localId, roster.value) ?? ''
}
</script>

<template>
  <section class="statistics-page [&_select]:min-h-[39px] [&_select]:rounded-[7px] [&_select]:border [&_select]:border-line [&_select]:bg-panel [&_select]:p-[7px] [&_select]:text-ink">
    <PageHeader :eyebrow="t('statistics.eyebrow')" :title="t('statistics.title')">
      <AppButton @click="emit('close')">{{ t('statistics.back') }}</AppButton>
    </PageHeader>
    <AppNotice v-if="error" tone="error" role="alert">{{ error }}</AppNotice>
    <p v-if="busy" class="statistics-hint" role="status">{{ t('statistics.loading') }}</p>
    <p v-if="!matchLink" class="statistics-hint">{{ t('statistics.shareFirst') }}</p>
    <TeamAccessCard
      :code="code"
      :busy="busy"
      :teams="teams"
      :team-id="teamId"
      :has-selected-team="!!selectedTeam"
      :include-practice="includePractice"
      :practice-count="practiceCount"
      @update:code="code = $event"
      @update:team-id="teamId = $event"
      @update:include-practice="includePractice = $event"
      @join="joinTeam"
      @coach="emit('coach-login')"
    />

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

    <template v-if="selectedTeam">
      <StatisticsRosterCard
        v-if="selectedTeam.isCoach"
        :busy="busy"
        :roster="roster"
        :player-name="playerName"
        :player-number="playerNumber"
        :player-private="playerPrivate"
        :editing-player-id="editingPlayerId"
        :display-player="displayPlayer"
        @update:player-name="playerName = $event"
        @update:player-number="playerNumber = $event"
        @update:player-private="playerPrivate = $event"
        @save="savePlayer"
        @cancel="editingPlayerId = null; playerName = ''; playerNumber = ''; playerPrivate = false"
        @edit="editPlayer"
      />

      <PlayerStatisticsCard
        :roster="roster"
        :selected-player-id="selectedPlayerId"
        :selected-player="selectedPlayer"
        :player-games="playerGames"
        :totals="totals"
        :trend="trend"
        :trend-count="trendCount"
        :selected-metric="selectedMetric"
        :trend-points="trendPoints"
        :match-label="matchLabel"
        :display-player="displayPlayer"
        @update:selected-player-id="selectedPlayerId = $event"
        @update:trend-count="trendCount = $event"
        @update:selected-metric="selectedMetric = $event"
      />

      <StatisticsHistoryCard
        :matches="visibleHistory"
        :roster="roster"
        :busy="busy"
        :match-label="matchLabel"
        :display-player="displayPlayer"
        @link="updateLink"
      />
    </template>
  </section>
</template>
