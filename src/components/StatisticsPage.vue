<script setup lang="ts">
import PageHeader from './PageHeader.vue'
import AppButton from './ui/AppButton.vue'
import AppCard from './ui/AppCard.vue'
import AppNotice from './ui/AppNotice.vue'
import FormField from './ui/FormField.vue'
import StatisticsMetricGrid from './StatisticsMetricGrid.vue'
import { errorMessage } from '../domain/guards'
import { computed, onMounted, ref, watch } from 'vue'
import { matchPlayerId, playerMatchStats, statKeys, sumPlayerStats, type PlayerStatKey } from '../domain/statistics'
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
    <AppCard :title="t('statistics.teamAccess')">
      <form class="statistics-inline flex flex-wrap items-end gap-2.5" @submit.prevent="joinTeam">
        <FormField>{{ t('statistics.teamCode') }}
          <input v-model="code" maxlength="24" autocomplete="off" autocapitalize="characters">
        </FormField>
        <AppButton variant="primary" type="submit" :disabled="busy || !code.trim()">{{ t('statistics.joinTeam') }}</AppButton>
      </form>
      <p class="statistics-hint">{{ t('statistics.teamCodeHint') }}</p>
      <AppButton @click="emit('coach-login')">{{ t('statistics.coachLogin') }}</AppButton>
      <label v-if="teams.length" class="match-sync-field statistics-team-select mt-4">{{ t('statistics.team') }}
        <select v-model="teamId" :disabled="busy"><option v-for="team in teams" :key="team.id" :value="team.id">{{ team.name }}</option></select>
      </label>
      <label v-if="selectedTeam" class="statistics-practice-filter mt-3 flex items-center gap-2 text-[13px]">
        <input v-model="includePractice" type="checkbox">
        {{ t('statistics.includePractice', { count: practiceCount }) }}
      </label>
    </AppCard>

    <AppCard v-if="matchLink && scorers" :title="t('statistics.currentMatch')">
      <p class="statistics-hint">{{ t('statistics.scorerHint') }}</p>
      <p v-if="scorers.scorerId" class="statistics-hint">{{ t('roles.scorerIs', { name: scorers.scorerName ?? '' }) }}</p>
      <template v-if="scorers.canManageLive && !scorers.scorerId">
        <label class="match-sync-field">{{ t('sessions.liveScorer') }}
          <select v-model="liveScorerId">
            <option v-for="scorer in scorers.scorers" :key="scorer.id" :value="scorer.id" :disabled="!scorer.updatedAt">{{ scorer.name }} · {{ scorer.updatedAt ? new Date(scorer.updatedAt).toLocaleString() : t('statistics.noSnapshot') }}</option>
          </select>
        </label>
        <AppButton :disabled="busy || !liveScorerId || liveScorerId === scorers.liveTrackerId" @click="changeLiveScorer">{{ t('sessions.setLiveScorer') }}</AppButton>
      </template>
      <label v-if="!scorers.scorerId" class="match-sync-field">{{ t('statistics.officialScorer') }}
        <select v-model="scorerId">
          <option v-for="scorer in scorers.scorers" :key="scorer.id" :value="scorer.id" :disabled="!scorer.updatedAt">
            {{ scorer.name }} · {{ scorer.updatedAt ? new Date(scorer.updatedAt).toLocaleString() : t('statistics.noSnapshot') }}
          </option>
        </select>
      </label>
      <p v-if="scorers.finishedAt" class="statistics-hint">{{ t('statistics.finishedAt', { date: new Date(scorers.finishedAt).toLocaleString() }) }}</p>
      <AppButton v-if="scorers.finishedAt && !scorers.scorerId" variant="primary" :disabled="busy || !scorerId" @click="changeScorer">{{ t('statistics.changeScorer') }}</AppButton>
      <AppButton v-else-if="!scorers.finishedAt" variant="primary" :disabled="busy || !teamId || (!!currentTeamId && teamId !== currentTeamId) || !scorers.scorers.some((scorer) => scorer.id === scorerId && scorer.updatedAt) || syncStatus !== 'synced'" @click="finishMatch">{{ t('statistics.finishMatch') }}</AppButton>
      <p v-if="!scorers.finishedAt && currentTeamId && teamId && teamId !== currentTeamId" class="statistics-hint">{{ t('statistics.wrongTeam') }}</p>
      <p v-if="!scorers.finishedAt && syncStatus !== 'synced'" class="statistics-hint">{{ t('statistics.syncBeforeFinish') }}</p>
    </AppCard>

    <template v-if="selectedTeam">
      <details v-if="selectedTeam.isCoach" class="panel statistics-card statistics-roster-editor open:[&_summary]:mb-3">
        <summary class="cursor-pointer font-display text-xl font-bold">{{ t('statistics.manageRoster') }}</summary>
        <p class="statistics-hint">{{ t('statistics.privateHint') }}</p>
        <form class="statistics-player-form flex flex-wrap items-end gap-2.5" @submit.prevent="savePlayer">
          <label class="match-sync-field min-w-[90px]">{{ t('statistics.playerName') }}<input v-model="playerName" maxlength="100" required></label>
          <label class="match-sync-field min-w-[90px]">{{ t('statistics.jersey') }}<input v-model="playerNumber" inputmode="numeric" pattern="[0-9]{1,2}" required></label>
          <label><input v-model="playerPrivate" type="checkbox"> {{ t('statistics.private') }}</label>
          <AppButton variant="primary" type="submit" :disabled="busy">{{ t(editingPlayerId ? 'statistics.savePlayer' : 'statistics.addPlayer') }}</AppButton>
          <AppButton v-if="editingPlayerId" @click="editingPlayerId = null; playerName = ''; playerNumber = ''; playerPrivate = false">{{ t('statistics.cancel') }}</AppButton>
        </form>
        <ul class="statistics-roster list-none p-0">
          <li v-for="player in roster" :key="player.id" class="flex items-center justify-between gap-2.5">
            <span>#{{ player.jerseyNumber }} · {{ displayPlayer(player) }} <small v-if="player.isPrivate">{{ t('statistics.private') }}</small></span>
            <button type="button" class="text-button" @click="editPlayer(player)">{{ t('statistics.edit') }}</button>
          </li>
        </ul>
      </details>

      <AppCard :title="t('statistics.players')">
        <p v-if="!roster.length" class="statistics-hint">{{ t('statistics.emptyRoster') }}</p>
        <label v-else class="match-sync-field">{{ t('statistics.player') }}
          <select v-model="selectedPlayerId">
            <option v-for="player in roster" :key="player.id" :value="player.id">{{ displayPlayer(player) }} · #{{ player.jerseyNumber }}</option>
          </select>
        </label>
        <template v-if="selectedPlayer">
          <h3 class="my-2.5 mt-[22px] text-[15px]">{{ t('statistics.lifetime', { count: playerGames.length }) }}</h3>
          <StatisticsMetricGrid :items="statKeys.map((key) => ({ key, value: totals[key], label: t(`statistics.metric.${key}`) }))" />
          <h3 class="my-2.5 mt-[22px] text-[15px]">{{ t('statistics.trends') }}</h3>
          <label class="match-sync-field">{{ t('statistics.trendCount') }}
            <select v-model.number="trendCount">
              <option :value="5">5</option><option :value="10">10</option><option :value="20">20</option>
              <option :value="Number.MAX_SAFE_INTEGER">{{ t('statistics.allMatches') }}</option>
            </select>
          </label>
          <label class="match-sync-field">{{ t('statistics.metricLabel') }}
            <select v-model="selectedMetric"><option v-for="key in statKeys" :key="key" :value="key">{{ t(`statistics.metric.${key}`) }}</option></select>
          </label>
          <p v-if="!trend.length" class="statistics-hint">{{ t('statistics.noGames') }}</p>
          <template v-else>
            <svg class="statistics-chart mt-3 h-[140px] w-full overflow-visible text-orange" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline :points="trendPoints" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
              <circle v-for="(point, index) in trendPoints.split(' ')" :key="index" :cx="point.split(',')[0]" :cy="point.split(',')[1]" r="1.5" />
            </svg>
            <ol class="statistics-trend-values pl-5 text-xs leading-[1.7]">
              <li v-for="item in trend" :key="item.match.id">{{ matchLabel(item.match) }}: {{ item.stats[selectedMetric] }}</li>
            </ol>
          </template>
          <h3 class="my-2.5 mt-[22px] text-[15px]">{{ t('statistics.perMatch') }}</h3>
          <article v-for="item in playerGames" :key="item.match.id" class="statistics-match border-t border-line py-3.5 [&_.statistics-metrics]:mt-2.5">
            <strong>{{ matchLabel(item.match) }}</strong>
            <StatisticsMetricGrid :items="statKeys.map((key) => ({ key, value: item.stats[key], label: t(`statistics.metric.${key}`) }))" />
          </article>
        </template>
      </AppCard>

      <AppCard :title="t('statistics.history')">
        <p class="statistics-hint">{{ t('statistics.mappingHint') }}</p>
        <p v-if="!visibleHistory.length" class="statistics-hint">{{ t('statistics.noHistory') }}</p>
        <article v-for="match in visibleHistory" :key="match.id" class="statistics-match border-t border-line py-3.5">
          <strong>{{ matchLabel(match) }}</strong>
          <p class="statistics-hint">{{ t('statistics.snapshotTime', { date: new Date(match.snapshotUpdatedAt).toLocaleString() }) }}</p>
          <div v-for="player in match.game.players.filter((p) => p.teamId === match.game.teams[0].id)" :key="player.id" class="statistics-link mt-2 flex items-center gap-3">
            <span>#{{ player.jerseyNumber || '—' }}</span>
            <select class="min-h-[39px] min-w-0 flex-1 rounded-[7px] border border-line bg-panel p-[7px] text-ink" :value="matchPlayerId(match, player.id, roster) ?? ''" :disabled="!match.canEdit || busy" :aria-label="t('statistics.linkPlayer', { number: player.jerseyNumber })" @change="updateLink(match, player.id, $event)">
              <option value="">{{ t('statistics.unlinked') }}</option>
              <option v-for="person in roster" :key="person.id" :value="person.id"
                :disabled="match.game.players.some((other) => other.id !== player.id && matchPlayerId(match, other.id, roster) === person.id)">
                {{ displayPlayer(person) }} · #{{ person.jerseyNumber }}
              </option>
            </select>
          </div>
          <p v-if="!match.canEdit" class="statistics-hint">{{ t('statistics.matchMemberToLink') }}</p>
        </article>
      </AppCard>
    </template>
  </section>
</template>
