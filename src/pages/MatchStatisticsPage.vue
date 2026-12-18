<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from '../services/sharedMatch'
import { loadCompletedMatchReport, type CompletedMatchReport } from '../services/statistics'
import { calculatePlayerBoxScore, shotPercentage } from '../domain/statistics'
import { getScore, type Player } from '../domain/game'
import { errorMessage } from '../domain/guards'
import { useLocale } from '../i18n/useLocale'
import AppButton from '../ui/AppButton.vue'
import AppNotice from '../ui/AppNotice.vue'
import PageHeader from '../ui/PageHeader.vue'
import ShotLocationChart from '../features/statistics/ShotLocationChart.vue'
import { createPlayerReportPng } from '../services/playerReportImage'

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
const players = computed(() => report.value?.game.players
  .filter((player) => player.teamId === selectedTeam.value?.id)
  .sort((left, right) => jerseyOrder(left.jerseyNumber) - jerseyOrder(right.jerseyNumber)) ?? [])
const playerRows = computed(() => report.value
  ? players.value.map((player) => ({ player, stats: calculatePlayerBoxScore(report.value!.game.actions, player.id) }))
  : [])
const teamTotals = computed(() => playerRows.value.reduce((total, row) => {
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
}, {
  points: 0, rebounds: 0, assists: 0, turnovers: 0, steals: 0, blocks: 0, fouls: 0,
  fieldGoals: { made: 0, attempted: 0 }, twoPointers: { made: 0, attempted: 0 },
  threePointers: { made: 0, attempted: 0 }, freeThrows: { made: 0, attempted: 0 },
}))
const selectedPlayer = computed(() => report.value?.game.players.find((player) => player.id === selectedPlayerId.value) ?? null)
const selectedPlayerIndex = computed(() => players.value.findIndex((player) => player.id === selectedPlayerId.value))
const selectedPlayerTeam = computed(() => report.value?.game.teams.find((team) => team.id === selectedPlayer.value?.teamId))
const selectedStats = computed(() => report.value && selectedPlayer.value
  ? calculatePlayerBoxScore(report.value.game.actions, selectedPlayer.value.id)
  : null)
const selectedShotsWithLocation = computed(() => report.value?.game.actions.filter((action) =>
  action.playerId === selectedPlayer.value?.id && action.shotLocation && action.value > 1,
).length ?? 0)
const scores = computed(() => report.value ? getScore(report.value.game) : [])
const selectedTeamPoints = computed(() => scores.value.find((team) => team.id === selectedTeam.value?.id)?.points ?? 0)
const matchTitle = computed(() => teams.value.length === 2
  ? teams.value.map(displayTeamName).join(' – ')
  : `${props.game?.homeTeam ?? ''} – ${props.game?.awayTeam ?? ''}`)
const matchDate = computed(() => props.game?.date ?? report.value?.game.matchInfo?.date)

function jerseyOrder(number: string) {
  return Number.isFinite(Number(number)) ? Number(number) : Number.MAX_SAFE_INTEGER
}

function playerLabel(player: Player) {
  return displayPlayerName(player.name || t('app.defaultPlayer', { number: player.jerseyNumber || '—' }))
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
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
    console.error('Failed to load the completed match report.', reason)
    error.value = errorMessage(reason)
  } finally {
    loading.value = false
  }
}

async function sharePlayerImage() {
  if (!report.value || !selectedPlayer.value || creatingImage.value) return
  creatingImage.value = true
  imageMessage.value = ''
  try {
    const player = selectedPlayer.value
    const blob = await createPlayerReportPng({
      game: report.value.game,
      player,
      playerName: playerLabel(player),
      matchTitle: matchTitle.value,
      matchDate: matchDate.value ? formatDate(matchDate.value) : new Date(report.value.finishedAt).toLocaleDateString(locale.value),
      madeLabel: t('report.shotMade'),
      missedLabel: t('report.shotMissed'),
      locationLabel: t('report.shotMap'),
      backcourtLabel: t('report.backcourtShots'),
      missingLocationLabel: t('report.missingLocations'),
    })
    const cleanName = playerLabel(player).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'speler'
    const file = new File([blob], `watchtower-${cleanName}.png`, { type: 'image/png' })
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        title: `${playerLabel(player)} · ${matchTitle.value}`,
        text: t('report.shareText', { player: playerLabel(player), match: matchTitle.value }),
        files: [file],
      })
    } else {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      imageMessage.value = t('report.linkCopied')
    }
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') return
    console.error('Failed to create the player PNG.', reason)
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
          >{{ displayTeamName(team) }}</button>
        </div>

        <div class="report-table-wrap">
          <table class="report-box-score">
            <caption>{{ t('report.boxScore', { team: selectedTeam ? displayTeamName(selectedTeam) : '' }) }}</caption>
            <thead>
              <tr>
                <th>{{ t('statistics.player') }}</th><th>PTS</th><th>2P</th><th>3P</th><th>FT</th>
                <th>REB</th><th>AST</th><th>TO</th><th>STL</th><th>BLK</th><th>PF</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="{ player, stats } in playerRows" :key="player.id" :data-selected="selectedPlayerId === player.id">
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
                <td>{{ stats.rebounds }}</td><td>{{ stats.assists }}</td>
                <td>{{ stats.turnovers }}</td><td>{{ stats.steals }}</td>
                <td>{{ stats.blocks }}</td><td>{{ stats.fouls }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{{ t('statistics.team') }}</th>
                <td>{{ selectedTeamPoints }}</td>
                <td>{{ teamTotals.twoPointers.made }}/{{ teamTotals.twoPointers.attempted }}</td>
                <td>{{ teamTotals.threePointers.made }}/{{ teamTotals.threePointers.attempted }}</td>
                <td>{{ teamTotals.freeThrows.made }}/{{ teamTotals.freeThrows.attempted }}</td>
                <td>{{ teamTotals.rebounds }}</td><td>{{ teamTotals.assists }}</td>
                <td>{{ teamTotals.turnovers }}</td><td>{{ teamTotals.steals }}</td>
                <td>{{ teamTotals.blocks }}</td><td>{{ teamTotals.fouls }}</td>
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
          <AppButton variant="primary" class="report-share" :disabled="creatingImage" @click="sharePlayerImage">
            {{ creatingImage ? t('report.creating') : t('report.share') }}
          </AppButton>
        </header>
        <div class="report-player-stats">
          <div><strong>{{ selectedStats.points }}</strong><span>PTS</span></div>
          <div><strong>{{ selectedStats.rebounds }}</strong><span>REB</span></div>
          <div><strong>{{ selectedStats.assists }}</strong><span>AST</span></div>
          <div><strong>{{ selectedStats.fieldGoals.made }}/{{ selectedStats.fieldGoals.attempted }}</strong><span>FG · {{ shotPercentage(selectedStats.fieldGoals) }}%</span></div>
          <div><strong>{{ selectedStats.threePointers.made }}/{{ selectedStats.threePointers.attempted }}</strong><span>3P</span></div>
          <div><strong>{{ selectedStats.freeThrows.made }}/{{ selectedStats.freeThrows.attempted }}</strong><span>FT</span></div>
          <div><strong>{{ selectedStats.steals }}</strong><span>STL</span></div>
          <div><strong>{{ selectedStats.blocks }}</strong><span>BLK</span></div>
        </div>
        <div class="report-player-body">
          <div>
            <h3>{{ t('report.shotMap') }}</h3>
            <ShotLocationChart :actions="report.game.actions" :player-id="selectedPlayer.id" />
          </div>
          <dl class="report-player-detail">
            <div><dt>{{ t('report.reboundSplit') }}</dt><dd>{{ selectedStats.offensiveRebounds }} ORB · {{ selectedStats.defensiveRebounds }} DRB</dd></div>
            <div><dt>{{ t('statistics.metric.turnovers') }}</dt><dd>{{ selectedStats.turnovers }}</dd></div>
            <div><dt>{{ t('statistics.metric.fouls') }}</dt><dd>{{ selectedStats.fouls }}</dd></div>
            <div><dt>{{ t('report.shotsWithLocation') }}</dt><dd>{{ selectedShotsWithLocation }}</dd></div>
          </dl>
        </div>
        <p v-if="imageMessage" class="statistics-hint" role="status">{{ imageMessage }}</p>
      </article>
    </template>
  </section>
</template>
