<script setup lang="ts">
import { reportError } from '../services/logger'
import { computed, onMounted, ref, watch } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import { loadCompletedMatchReport, type CompletedMatchReport } from '../services/statistics'
import { calculatePlayerBoxScore, matchBestBoxScoreKeys, shotPercentage } from '../domain/statistics'
import { getScore, type Player } from '../domain/game'
import { errorMessage } from '../domain/guards'
import { useLocale } from '../i18n/useLocale'
import AppButton from '../ui/AppButton.vue'
import AppNotice from '../ui/AppNotice.vue'
import PageHeader from '../ui/PageHeader.vue'
import ShotLocationChart from '../features/statistics/ShotLocationChart.vue'
import { createPlayerReportPngs, type PlayerReportImageInput } from '../services/playerReportImage'

const props = defineProps<{
  game: ScheduleGame
  session: MatchSession
}>()
const emit = defineEmits<{ close: [] }>()
const { t, locale, displayPlayerName, displayTeamName } = useLocale()
const report = ref<CompletedMatchReport | null>(null)
const loading = ref(true)
const error = ref('')
const imageMessage = ref('')
const creatingImage = ref(false)
const selectedTeamId = ref('')
const selectedPlayerId = ref('')
const resolvedMatchId = computed(() => props.session.id)

const teams = computed(() => report.value?.game.teams ?? props.session?.teams ?? [])
const selectedTeam = computed(() => teams.value.find((team) => team.id === selectedTeamId.value) ?? teams.value[0])
const players = computed(
  () =>
    report.value?.game.players
      .filter((player) => player.teamId === selectedTeam.value?.id)
      .sort((left, right) => jerseyOrder(left.jerseyNumber) - jerseyOrder(right.jerseyNumber)) ?? [],
)
const allPlayers = computed(() => {
  const teamOrder = new Map(teams.value.map((team, index) => [team.id, index]))
  return [...(report.value?.game.players ?? [])].sort(
    (left, right) =>
      (teamOrder.get(left.teamId) ?? 0) - (teamOrder.get(right.teamId) ?? 0) ||
      jerseyOrder(left.jerseyNumber) - jerseyOrder(right.jerseyNumber),
  )
})
const playerRows = computed(() =>
  report.value
    ? players.value.map((player) => ({ player, stats: calculatePlayerBoxScore(report.value!.game.actions, player.id) }))
    : [],
)
const teamTotals = computed(() =>
  playerRows.value.reduce(
    (total, row) => {
      total.points += row.stats.points
      total.rebounds += row.stats.rebounds
      total.assists += row.stats.assists
      total.turnovers += row.stats.turnovers
      total.steals += row.stats.steals
      total.blocks += row.stats.blocks
      total.fouls += row.stats.fouls
      for (const key of ['fieldGoals', 'twoPointers', 'threePointers', 'freeThrows'] as const) {
        total[key].made += row.stats[key].made
        total[key].attempted += row.stats[key].attempted
      }
      return total
    },
    {
      points: 0,
      rebounds: 0,
      assists: 0,
      turnovers: 0,
      steals: 0,
      blocks: 0,
      fouls: 0,
      fieldGoals: { made: 0, attempted: 0 },
      twoPointers: { made: 0, attempted: 0 },
      threePointers: { made: 0, attempted: 0 },
      freeThrows: { made: 0, attempted: 0 },
    },
  ),
)
const selectedPlayer = computed(
  () => report.value?.game.players.find((player) => player.id === selectedPlayerId.value) ?? null,
)
const selectedPlayerIndex = computed(() => players.value.findIndex((player) => player.id === selectedPlayerId.value))
const selectedPlayerTeam = computed(() =>
  report.value?.game.teams.find((team) => team.id === selectedPlayer.value?.teamId),
)
const selectedStats = computed(() =>
  report.value && selectedPlayer.value
    ? calculatePlayerBoxScore(report.value.game.actions, selectedPlayer.value.id)
    : null,
)
const selectedMatchBest = computed<ReadonlySet<string>>(() =>
  report.value && selectedPlayer.value
    ? matchBestBoxScoreKeys(
        report.value.game.actions,
        selectedPlayer.value.id,
        players.value.map((player) => player.id),
      )
    : new Set<string>(),
)
const selectedMetricCards = computed(() => {
  if (!selectedStats.value) return []
  const stats = selectedStats.value
  return [
    { key: 'points', label: t('statistics.metric.points'), value: stats.points },
    { key: 'rebounds', label: t('statistics.metric.rebounds'), value: stats.rebounds },
    { key: 'assists', label: t('statistics.metric.assists'), value: stats.assists },
    { key: 'turnovers', label: t('statistics.metric.turnovers'), value: stats.turnovers },
    {
      key: 'fieldGoals',
      label: t('report.fieldGoals'),
      value: `${stats.fieldGoals.made} - ${stats.fieldGoals.attempted}`,
      percentage: `${shotPercentage(stats.fieldGoals)}%`,
    },
    {
      key: 'threePointers',
      label: t('report.threePointers'),
      value: `${stats.threePointers.made} - ${stats.threePointers.attempted}`,
      percentage: `${shotPercentage(stats.threePointers)}%`,
    },
    {
      key: 'freeThrows',
      label: t('report.freeThrows'),
      value: `${stats.freeThrows.made} - ${stats.freeThrows.attempted}`,
      percentage: `${shotPercentage(stats.freeThrows)}%`,
    },
    { key: 'steals', label: t('statistics.metric.steals'), value: stats.steals },
    { key: 'fouls', label: t('statistics.metric.fouls'), value: stats.fouls },
    { key: 'blocks', label: t('statistics.metric.blocks'), value: stats.blocks },
    { key: 'offensiveRebounds', label: t('report.offensiveRebounds'), value: stats.offensiveRebounds },
    { key: 'defensiveRebounds', label: t('report.defensiveRebounds'), value: stats.defensiveRebounds },
  ]
})
const scores = computed(() => (report.value ? getScore(report.value.game) : []))
const selectedTeamPoints = computed(() => scores.value.find((team) => team.id === selectedTeam.value?.id)?.points ?? 0)
const matchTitle = computed(() =>
  teams.value.length === 2
    ? teams.value.map(displayTeamName).join(' – ')
    : `${props.game?.homeTeam ?? ''} – ${props.game?.awayTeam ?? ''}`,
)
const matchDate = computed(() => props.game?.date ?? report.value?.game.matchInfo?.date)

function jerseyOrder(number: string) {
  return Number.isFinite(Number(number)) ? Number(number) : Number.MAX_SAFE_INTEGER
}

function playerLabel(player: Player) {
  return displayPlayerName(player.name || t('app.defaultPlayer', { number: player.jerseyNumber || '—' }))
}

function teamInitials(name: string) {
  return (
    name
      .match(/[A-Za-zÀ-ÿ0-9]+/gu)
      ?.slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || '—'
  )
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function selectPlayer(player: Player) {
  selectedPlayerId.value = player.id
  selectedTeamId.value = player.teamId
}

function selectTeam(teamId: string) {
  selectedTeamId.value = teamId
  const first = report.value?.game.players.find((player) => player.teamId === teamId)
  selectedPlayerId.value = first?.id ?? ''
}

function movePlayer(step: number) {
  if (!players.value.length) return
  const index = (selectedPlayerIndex.value + step + players.value.length) % players.value.length
  selectPlayer(players.value[index])
}

async function loadReport() {
  if (!resolvedMatchId.value) return
  loading.value = true
  error.value = ''
  report.value = null
  imageMessage.value = ''
  try {
    report.value = await loadCompletedMatchReport(resolvedMatchId.value)
    if (!report.value) return
    selectedTeamId.value = report.value.game.teams[0]?.id ?? ''
    const firstPlayer = report.value.game.players.find((player) => player.teamId === selectedTeamId.value)
    const initialPlayer = firstPlayer ?? report.value.game.players[0]
    if (initialPlayer) selectPlayer(initialPlayer)
  } catch (reason) {
    reportError('Failed to load the completed match report.', reason)
    error.value = errorMessage(reason)
  } finally {
    loading.value = false
  }
}

function filePart(value: string) {
  return (
    value
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'speler'
  )
}

function reportFileName(player: Player) {
  const date = (matchDate.value || report.value!.finishedAt.slice(0, 10)).replaceAll('-', '')
  return `${date}_${filePart(playerLabel(player))}_stats.png`
}

function playerReportInput(player: Player): PlayerReportImageInput {
  return {
    game: report.value!.game,
    player,
    playerName: playerLabel(player),
    matchTitle: matchTitle.value,
    matchDate: matchDate.value
      ? formatDate(matchDate.value)
      : new Date(report.value!.finishedAt).toLocaleDateString(locale.value),
    matchLocation: props.game.venue,
    finalLabel: t('report.final'),
    matchBestLabel: t('report.matchBest'),
    homeLogoUrl: props.game.homeLogoUrl,
    awayLogoUrl: props.game.awayLogoUrl,
    statLabels: {
      points: t('statistics.metric.points'),
      rebounds: t('statistics.metric.rebounds'),
      assists: t('statistics.metric.assists'),
      steals: t('statistics.metric.steals'),
      fieldGoals: t('report.fieldGoals'),
      threePointers: t('report.threePointers'),
      freeThrows: t('report.freeThrows'),
      turnovers: t('statistics.metric.turnovers'),
      fouls: t('statistics.metric.fouls'),
      blocks: t('statistics.metric.blocks'),
      offensiveRebounds: t('report.offensiveRebounds'),
      defensiveRebounds: t('report.defensiveRebounds'),
    },
    madeLabel: t('report.shotMade'),
    missedLabel: t('report.shotMissed'),
    locationLabel: t('report.shotMap'),
    backcourtLabel: t('report.backcourtShots'),
    missingLocationLabel: t('report.missingLocations'),
  }
}

async function downloadPlayerImages() {
  if (!report.value || !allPlayers.value.length || creatingImage.value) return
  creatingImage.value = true
  imageMessage.value = ''
  try {
    const blobs = await createPlayerReportPngs(allPlayers.value.map(playerReportInput))
    const files = blobs.map((blob, index) => {
      const player = allPlayers.value[index]
      return new File([blob], reportFileName(player), { type: 'image/png' })
    })
    for (const file of files) {
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.hidden = true
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    imageMessage.value = t('report.linkCopied')
  } catch (reason) {
    reportError('Failed to create the player PNG files.', reason)
    imageMessage.value = t('report.shareFailed')
  } finally {
    creatingImage.value = false
  }
}

onMounted(loadReport)
watch(resolvedMatchId, loadReport)
</script>

<template>
  <section class="statistics-page completed-report" :data-match-id="resolvedMatchId">
    <PageHeader :eyebrow="t('report.eyebrow')" :title="matchTitle">
      <AppButton @click="emit('close')">{{ t('sessions.backToHistory') }}</AppButton>
    </PageHeader>

    <AppNotice v-if="error" tone="error" role="alert">{{ error }}</AppNotice>
    <p v-else-if="loading" class="statistics-hint" role="status">{{ t('statistics.loading') }}</p>
    <AppNotice v-else-if="!report" tone="info">{{ t('report.notFinished') }}</AppNotice>

    <template v-else>
      <section class="report-scoreboard" aria-label="Eindstand">
        <div class="report-meta">
          <span>{{ matchDate ? formatDate(matchDate) : new Date(report.finishedAt).toLocaleDateString(locale) }}</span>
          <span v-if="game?.venue">{{ game.venue }}</span>
          <span class="report-final-label">{{ t('report.final') }}</span>
        </div>
        <div class="report-score">
          <strong>{{ displayTeamName(scores[0] ?? { id: 'home', name: teams[0]?.name ?? '' }) }}</strong>
          <b>{{ scores[0]?.points ?? 0 }} <span>–</span> {{ scores[1]?.points ?? 0 }}</b>
          <strong>{{ displayTeamName(scores[1] ?? { id: 'away', name: teams[1]?.name ?? '' }) }}</strong>
        </div>
      </section>

      <div class="report-team-tabs" role="group" :aria-label="t('statistics.team')">
        <button
          v-for="team in teams"
          :key="team.id"
          type="button"
          :aria-pressed="selectedTeamId === team.id"
          :data-selected="selectedTeamId === team.id"
          @click="selectTeam(team.id)"
        >
          {{ displayTeamName(team) }}
        </button>
      </div>

      <div class="report-table-wrap">
        <table class="report-box-score">
          <caption>
            {{
              t('report.boxScore', { team: selectedTeam ? displayTeamName(selectedTeam) : '' })
            }}
          </caption>
          <thead>
            <tr>
              <th>{{ t('statistics.player') }}</th>
              <th>PTS</th>
              <th>2P</th>
              <th>3P</th>
              <th>FT</th>
              <th>REB</th>
              <th>AST</th>
              <th>TO</th>
              <th>STL</th>
              <th>BLK</th>
              <th>PF</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="{ player, stats } in playerRows"
              :key="player.id"
              :data-selected="selectedPlayerId === player.id"
              @click="selectPlayer(player)"
            >
              <th scope="row">
                <button type="button" class="report-player-select" @click="selectPlayer(player)">
                  <span class="report-jersey">{{ player.jerseyNumber || '—' }}</span>
                  {{ playerLabel(player) }}
                </button>
              </th>
              <td class="report-leading">{{ stats.points }}</td>
              <td>{{ stats.twoPointers.made }}/{{ stats.twoPointers.attempted }}</td>
              <td>{{ stats.threePointers.made }}/{{ stats.threePointers.attempted }}</td>
              <td>{{ stats.freeThrows.made }}/{{ stats.freeThrows.attempted }}</td>
              <td>{{ stats.rebounds }}</td>
              <td>{{ stats.assists }}</td>
              <td>{{ stats.turnovers }}</td>
              <td>{{ stats.steals }}</td>
              <td>{{ stats.blocks }}</td>
              <td>{{ stats.fouls }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{{ t('statistics.team') }}</th>
              <td>{{ selectedTeamPoints }}</td>
              <td>{{ teamTotals.twoPointers.made }}/{{ teamTotals.twoPointers.attempted }}</td>
              <td>{{ teamTotals.threePointers.made }}/{{ teamTotals.threePointers.attempted }}</td>
              <td>{{ teamTotals.freeThrows.made }}/{{ teamTotals.freeThrows.attempted }}</td>
              <td>{{ teamTotals.rebounds }}</td>
              <td>{{ teamTotals.assists }}</td>
              <td>{{ teamTotals.turnovers }}</td>
              <td>{{ teamTotals.steals }}</td>
              <td>{{ teamTotals.blocks }}</td>
              <td>{{ teamTotals.fouls }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <nav v-if="players.length" class="report-player-carousel" :aria-label="t('report.carousel')">
        <button type="button" :aria-label="t('report.previousPlayer')" @click="movePlayer(-1)">←</button>
        <span>{{ t('report.playerPosition', { current: selectedPlayerIndex + 1, total: players.length }) }}</span>
        <button type="button" :aria-label="t('report.nextPlayer')" @click="movePlayer(1)">→</button>
      </nav>

      <article v-if="selectedPlayer && selectedStats" class="report-player-card">
        <header>
          <span class="report-player-number">{{ selectedPlayer.jerseyNumber || '—' }}</span>
          <div>
            <p>{{ selectedPlayerTeam ? displayTeamName(selectedPlayerTeam) : '' }}</p>
            <h2>{{ playerLabel(selectedPlayer) }}</h2>
          </div>
          <AppButton
            variant="primary"
            class="report-share"
            :disabled="creatingImage"
            data-usage-screen="match_statistics"
            data-usage-action="player_png_download_all"
            @click="downloadPlayerImages"
          >
            {{ creatingImage ? t('report.creating') : t('report.share') }}
          </AppButton>
        </header>
        <div class="report-player-stats">
          <div v-for="metric in selectedMetricCards" :key="metric.label" :data-best="selectedMatchBest.has(metric.key)">
            <span>{{ metric.label }}</span>
            <strong>{{ metric.value }}</strong>
            <small v-if="metric.percentage">{{ metric.percentage }}</small>
            <em v-if="selectedMatchBest.has(metric.key)">{{ t('report.matchBest') }}</em>
          </div>
        </div>
        <div class="report-player-body">
          <div>
            <h3>{{ t('report.shotMap') }}</h3>
            <ShotLocationChart :actions="report.game.actions" :player-id="selectedPlayer.id" />
          </div>
        </div>
        <section class="report-player-result" aria-label="Eindstand">
          <div class="report-result-team">
            <img v-if="game.homeLogoUrl" :src="game.homeLogoUrl" alt="" />
            <span v-else class="report-result-logo">{{ teamInitials(teams[0]?.name ?? game.homeTeam) }}</span>
            <strong>{{ teams[0]?.name ?? game.homeTeam }}</strong>
            <b>{{ scores[0]?.points ?? game.homeScore ?? 0 }}</b>
          </div>
          <span class="report-result-final">{{ t('report.final') }}</span>
          <div class="report-result-team report-result-away">
            <img v-if="game.awayLogoUrl" :src="game.awayLogoUrl" alt="" />
            <span v-else class="report-result-logo">{{ teamInitials(teams[1]?.name ?? game.awayTeam) }}</span>
            <strong>{{ teams[1]?.name ?? game.awayTeam }}</strong>
            <b>{{ scores[1]?.points ?? game.awayScore ?? 0 }}</b>
          </div>
          <p>
            {{ matchDate ? formatDate(matchDate) : new Date(report.finishedAt).toLocaleDateString(locale)
            }}<template v-if="game.venue"> · {{ game.venue }}</template>
          </p>
        </section>
        <p v-if="imageMessage" class="statistics-hint" role="status">{{ imageMessage }}</p>
      </article>
    </template>
  </section>
</template>
